/**
 * SyncBot's cloud core — a Cloudflare Worker in front of Workers AI.
 *
 * The browser sends only the question and a few recent turns. Everything that
 * decides what the model sees happens here, with the same modules the frontend
 * uses (knowledge.ts, facts.ts, prompt.ts), so:
 *
 *  - the prompt cannot be replaced by a caller: this is not an open LLM proxy
 *    anyone could point at the free neuron allowance;
 *  - profile.json is not shipped per request. It is bundled into the Worker at
 *    deploy time and indexed once per isolate; each question pulls only the
 *    handful of chunks it needs (~1–2k tokens), never the 90 KB file;
 *  - looked-up and off-topic answers never reach the model at all, and cost
 *    zero neurons.
 *
 * Why bundled rather than fetched: the site's host answers non-browser requests
 * with a JavaScript bot challenge (aes.js), so the Worker cannot read
 * /data/profile.json from it. Redeploy (`npm run deploy`) after editing the
 * profile in the admin panel.
 */

import profileData from '../../data/profile.json';
import { resolveSiteTokens } from '../../frontend/src/data/siteTokens';
import { fastAnswer } from '../../frontend/src/lib/syncbot/facts';
import { buildDossier, type Dossier } from '../../frontend/src/lib/syncbot/knowledge';
import { buildMessages, type ChatTurn } from '../../frontend/src/lib/syncbot/prompt';
import type { Profile, ProfileData } from '../../frontend/src/types/profile';

export interface Env {
  AI: Ai;
  /** Workers AI model id, e.g. "@cf/ibm-granite/granite-4.0-h-micro". */
  MODEL: string;
  /** Human name shown to visitors, e.g. "IBM Granite 4.0 Micro". */
  MODEL_LABEL: string;
  /** Comma-separated origins allowed to call /chat. */
  ALLOWED_ORIGINS: string;
}

/* ------------------------------------------------------------------ limits */

/**
 * The neuron budget is the whole design constraint. Workers Free allows 10,000
 * neurons a day, and the target is at least 1,000 model answers within it — so
 * the *worst* request, not the average one, must stay under 10 neurons.
 *
 * Every input the visitor controls is capped below, and the assembled prompt is
 * cut to PROMPT_MAX_CHARS no matter what retrieval picked. At roughly 3 chars
 * per token (pessimistic for English) that bounds a request at ~1,700 input
 * tokens plus MAX_OUTPUT_TOKENS of output. On Granite 4.0 Micro (1,542 neurons
 * per M input, ~10,158 per M output) that is at most ~4.6 neurons: ~2,100
 * answers a day in the worst case, and more for typical questions (~3,000
 * characters of prompt). A pricier model changes these numbers — re-check them
 * before switching MODEL.
 */
const QUESTION_MAX_CHARS = 400;
const HISTORY_MAX_TURNS = 2;
const HISTORY_TURN_MAX_CHARS = 400;
const PROMPT_MAX_CHARS = 5_000;
/** Two or three sentences is ~60–100 tokens; this leaves room for a short list. */
const MAX_OUTPUT_TOKENS = 200;

/** Per-IP burst limit. Best effort: each isolate keeps its own window. */
const RATE_LIMIT = 12;
const RATE_WINDOW_MS = 60_000;

/** Durations in the dossier are computed from "now"; refresh them hourly. */
const DOSSIER_TTL_MS = 60 * 60_000;

/* --------------------------------------------------------------- knowledge */

const profile: Profile = resolveSiteTokens((profileData as unknown as ProfileData).profile);

let dossierCache: { builtAt: number; dossier: Dossier } | null = null;

function dossier(): Dossier {
  const now = Date.now();
  if (!dossierCache || now - dossierCache.builtAt > DOSSIER_TTL_MS) {
    dossierCache = { builtAt: now, dossier: buildDossier(profile) };
  }
  return dossierCache.dossier;
}

/* ------------------------------------------------------------- rate limit */

const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  // Keep the map from growing without bound on a long-lived isolate.
  if (hits.size > 5_000) {
    for (const [key, stamps] of hits) {
      if (stamps.every((at) => now - at >= RATE_WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

/**
 * Set when Workers AI reports the daily allocation is spent, so /health can tell
 * the next visitor to use the on-device model instead of failing on their first
 * question. Per isolate, so it is a hint rather than a guarantee.
 */
let exhaustedUntil = 0;

function nextUtcMidnight(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
}

/* -------------------------------------------------------------------- http */

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (allowedOrigin(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function allowedOrigin(origin: string, env: Env): boolean {
  return env.ALLOWED_ORIGINS.split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .includes(origin);
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
  });
}

/** Validates the request body down to what buildMessages expects. */
function parseBody(raw: unknown): { question: string; history: ChatTurn[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { question, history } = raw as { question?: unknown; history?: unknown };
  if (typeof question !== 'string') return null;
  const trimmed = question.trim().slice(0, QUESTION_MAX_CHARS);
  if (!trimmed) return null;

  const turns: ChatTurn[] = Array.isArray(history)
    ? history
        .filter(
          (turn): turn is ChatTurn =>
            !!turn &&
            typeof turn === 'object' &&
            (turn.role === 'user' || turn.role === 'assistant') &&
            typeof turn.content === 'string' &&
            turn.content.trim().length > 0
        )
        .slice(-HISTORY_MAX_TURNS)
        // Only the role and the text survive — a caller cannot slip in a system turn.
        .map((turn) => ({ role: turn.role, content: turn.content.slice(0, HISTORY_TURN_MAX_CHARS) }))
    : [];

  return { question: trimmed, history: turns };
}

/**
 * Hard ceiling on the prompt, whatever retrieval returned: oldest history goes
 * first, then the records are cut. This is what makes the neuron bound above a
 * guarantee rather than an average.
 */
function capPrompt(messages: { role: string; content: string }[]): { role: string; content: string }[] {
  const size = () => messages.reduce((sum, message) => sum + message.content.length, 0);
  while (size() > PROMPT_MAX_CHARS && messages.length > 2) messages.splice(1, 1);
  const overflow = size() - PROMPT_MAX_CHARS;
  if (overflow > 0) {
    const system = messages[0];
    system.content = system.content.slice(0, Math.max(system.content.length - overflow, 0));
  }
  return messages;
}

function quotaError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  // Only the daily-allocation error; a transient capacity error must not switch
  // the core off until midnight.
  return /4006|neurons?\b|daily free allocation/i.test(text);
}

async function chat(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!allowedOrigin(request.headers.get('Origin') ?? '', env)) {
    return json({ error: 'forbidden' }, 403, cors);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (rateLimited(ip)) return json({ error: 'rate' }, 429, cors);

  let body: { question: string; history: ChatTurn[] } | null = null;
  try {
    body = parseBody(await request.json());
  } catch {
    body = null;
  }
  if (!body) return json({ error: 'bad_request' }, 400, cors);

  const { info } = profile;
  const knowledge = dossier();

  // Same short-circuit as the page: contact details, experience totals,
  // questions about SyncBot, and off-topic refusals. Zero neurons.
  const looked = fastAnswer({
    profile,
    dossier: knowledge,
    question: body.question,
    modelLabel: env.MODEL_LABEL,
    where: 'cloud',
  });
  if (looked) return json({ answer: looked }, 200, cors);

  if (Date.now() < exhaustedUntil) return json({ error: 'quota' }, 429, cors);

  const messages = capPrompt(
    buildMessages(knowledge, body.history, body.question, info.full_name, info.first_name)
  );

  // Qwen3 models think out loud by default; that is output tokens nobody reads.
  if (/qwen3/i.test(env.MODEL)) {
    const last = messages[messages.length - 1];
    last.content = `${last.content} /no_think`;
  }

  try {
    const stream = (await env.AI.run(env.MODEL as keyof AiModels, {
      messages,
      stream: true,
      max_tokens: MAX_OUTPUT_TOKENS,
      // Low: every answer is a restatement of the records, not a piece of writing.
      temperature: 0.3,
      top_p: 0.9,
    } as never)) as unknown as ReadableStream;

    // Passed straight through: re-parsing the SSE here would spend the Free
    // plan's 10 ms of CPU on work the browser can do.
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        'X-SyncBot-Model': env.MODEL_LABEL,
        ...cors,
      },
    });
  } catch (error) {
    if (quotaError(error)) {
      exhaustedUntil = nextUtcMidnight();
      return json({ error: 'quota' }, 429, cors);
    }
    console.error('workers-ai', error);
    return json({ error: 'upstream' }, 502, cors);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (pathname === '/health' && request.method === 'GET') {
      return json(
        {
          ok: true,
          available: Date.now() >= exhaustedUntil,
          label: env.MODEL_LABEL,
          records: dossier().recordCount,
        },
        200,
        cors
      );
    }

    if (pathname === '/chat' && request.method === 'POST') return chat(request, env, cors);

    return json({ error: 'not_found' }, 404, cors);
  },
} satisfies ExportedHandler<Env>;
