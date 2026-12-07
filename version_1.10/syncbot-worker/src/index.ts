/**
 * SyncBot's cloud core — a Cloudflare Worker in front of several free model
 * tiers, with live web search.
 *
 * One question goes through:
 *
 *   1. fastAnswer      contact card, experience totals, "who are you": looked up,
 *                      zero model calls.
 *   2. classify        regexes decide whether it needs the web, his profile, and
 *                      how hard to think (router.ts).
 *   3. web             Gemini with Google Search grounding while the free daily
 *                      searches last; then Tavily / Brave / Wikipedia+DuckDuckGo
 *                      results pasted into the prompt (search.ts).
 *   4. answer          the first core that is not cooling down:
 *                      Gemini models → Groq → OpenRouter → Workers AI. When all
 *                      of them are spent the page moves to the visitor's GPU.
 *
 * Every outcome is written to one Durable Object (ledger.ts), which is what the
 * page's live limits panel shows: used and left per model and search source,
 * cooldowns, and when each quota resets.
 *
 * The browser sends only the question, the recent conversation and the web
 * toggle. The prompt is built here, so this is not an open proxy for anyone's
 * prompts; and profile.json is bundled at deploy time (the site's host answers
 * non-browser requests with a bot challenge). Redeploy after editing the profile.
 */

import portfolioData from '../../data/portfolio.json';
import { fastAnswer } from '../../frontend/src/lib/syncbot/facts';
import { retrieve, type Dossier } from '../../frontend/src/lib/syncbot/knowledge';
import type { ChatTurn } from '../../frontend/src/lib/syncbot/prompt';
import type { Portfolio } from '../../frontend/src/site/data/types';
import type { Profile } from '../../frontend/src/types/profile';
import { int, list, prettyModel, type Env } from './env';
import { nextReset, type Period, type Settle, type Snapshot } from './ledger';
import { cloudSystemPrompt, type WebMode } from './persona';
import { legacyProfile, portfolioDossier } from './portfolio';
import { call, type Attempt, type Candidate, type CallInput, type ProviderId } from './providers';
import { classify } from './router';
import { webSearch, type SearchProvider, type Source } from './search';

export { Ledger } from './ledger';

/* ------------------------------------------------------------------ limits */

/** Long enough to paste a maths problem or a code snippet. */
const QUESTION_MAX_CHARS = 4_000;
/** The conversation window: the last turns, newest kept whole. */
const HISTORY_MAX_TURNS = 12;
const HISTORY_TURN_MAX_CHARS = 6_000;
// Groq's free tier counts tokens per minute: the window is sized to fit it.
const HISTORY_MAX_CHARS = 9_000;
/** Profile records pulled for a question about him. */
const PROFILE_BUDGET_CHARS = 5_200;

/** Durations in the dossier are computed from "now"; refresh them hourly. */
const DOSSIER_TTL_MS = 60 * 60_000;

/* --------------------------------------------------------------- knowledge */

const portfolio = portfolioData as unknown as Portfolio;
/** The old shape, still read by facts.ts and router.ts. */
const profile: Profile = legacyProfile(portfolio);

let dossierCache: { builtAt: number; dossier: Dossier } | null = null;

function dossier(): Dossier {
  const now = Date.now();
  if (!dossierCache || now - dossierCache.builtAt > DOSSIER_TTL_MS) {
    dossierCache = { builtAt: now, dossier: portfolioDossier(portfolio) };
  }
  return dossierCache.dossier;
}

/* -------------------------------------------------------------- candidates */

const PERIOD: Record<ProviderId, Period> = {
  gemini: 'pt-day',
  groq: 'utc-day',
  openrouter: 'utc-day',
  'workers-ai': 'utc-day',
};

const SEARCH_PERIOD: Record<SearchProvider | 'google', Period> = {
  google: 'pt-day',
  tavily: 'utc-month',
  brave: 'utc-month',
  open: 'utc-day',
};

function hasKey(env: Env, provider: ProviderId): boolean {
  if (provider === 'gemini') return !!env.GEMINI_API_KEY;
  if (provider === 'groq') return !!env.GROQ_API_KEY;
  if (provider === 'openrouter') return !!env.OPENROUTER_API_KEY;
  return true;
}

/** Groq and OpenRouter can serve the same open model, so their labels carry the provider. */
const PROVIDER_SUFFIX: Partial<Record<ProviderId, string>> = { groq: ' · Groq', openrouter: ' · OpenRouter' };

function candidate(provider: ProviderId, model: string, grounded = false, label?: string): Candidate {
  return {
    key: `${grounded ? 'gemini-search' : provider}:${model}`,
    provider,
    model,
    label: label ?? `${prettyModel(model)}${PROVIDER_SUFFIX[provider] ?? ''}`,
    period: PERIOD[provider],
    grounded,
  };
}

/** Every answering core, in the order they are tried — including ones with no key, for the panel. */
function chatCandidates(env: Env): Candidate[] {
  return [
    ...list(env.GEMINI_MODELS).map((model) => candidate('gemini', model)),
    ...list(env.GROQ_MODELS).map((model) => candidate('groq', model)),
    ...list(env.OPENROUTER_MODELS).map((model) => candidate('openrouter', model)),
    ...(env.WORKERS_AI_MODEL ? [candidate('workers-ai', env.WORKERS_AI_MODEL, false, env.WORKERS_AI_LABEL)] : []),
  ];
}

function searchCandidates(env: Env): Candidate[] {
  return list(env.GEMINI_SEARCH_MODELS).map((model) => candidate('gemini', model, true));
}

/* ------------------------------------------------------------- live limits */

export type LimitState = 'ready' | 'cooling' | 'resting' | 'off';

export interface LimitRow {
  key: string;
  group: 'core' | 'search';
  provider: string;
  label: string;
  used: number;
  limit?: number;
  left?: number;
  /** True when `left` came from the provider itself rather than our own count. */
  live: boolean;
  state: LimitState;
  until?: number;
  reason?: string;
  resetsAt: number;
  period: Period;
}

export interface Limits {
  at: number;
  you: { used: number; limit: number; resetsAt: number };
  rows: LimitRow[];
}

function configuredLimit(env: Env, key: string, model: string, provider: string): number | undefined {
  const table = env.LIMITS ?? {};
  const value = table[key] ?? table[model] ?? table[provider];
  return typeof value === 'number' && value > 0 ? value : undefined;
}

function limitRow(
  env: Env,
  snapshot: Snapshot,
  row: { key: string; group: LimitRow['group']; provider: string; model: string; label: string; period: Period; enabled: boolean; limit?: number }
): LimitRow {
  const entry = snapshot.entries[row.key];
  const used = entry?.used ?? 0;
  // Our own cap wins: it is the number the visitor is promised.
  const limit = configuredLimit(env, row.key, row.model, row.provider) ?? row.limit ?? entry?.limit;
  const live = entry?.remaining !== undefined;
  const own = limit !== undefined ? Math.max(limit - used, 0) : undefined;
  // The tighter of our own cap and what the provider reports.
  const left = live && own !== undefined ? Math.min(entry!.remaining!, own) : live ? entry!.remaining : own;
  const cooling = !!entry?.until && entry.until > snapshot.at;
  const resting = cooling && /daily|monthly|search not offered/.test(entry?.reason ?? '');
  const state: LimitState = !row.enabled
    ? 'off'
    : resting || left === 0
      ? 'resting'
      : cooling
        ? 'cooling'
        : 'ready';
  return {
    key: row.key,
    group: row.group,
    provider: row.provider,
    label: row.label,
    used,
    limit,
    left,
    live,
    state,
    until: cooling ? entry!.until : undefined,
    reason: cooling ? entry!.reason : !row.enabled ? 'no API key' : undefined,
    resetsAt: entry?.resetsAt ?? nextReset(row.period, snapshot.at),
    period: row.period,
  };
}

function limitsView(env: Env, snapshot: Snapshot, ipUsed: number): Limits {
  const cores = chatCandidates(env).map((item) =>
    limitRow(env, snapshot, {
      key: item.key,
      group: 'core',
      provider: item.provider,
      model: item.model,
      label: item.label,
      period: item.period,
      enabled: hasKey(env, item.provider),
    })
  );

  const searches: LimitRow[] = [
    limitRow(env, snapshot, {
      key: 'search:google',
      group: 'search',
      provider: 'google',
      model: 'google',
      label: 'Google Search (Gemini)',
      period: SEARCH_PERIOD.google,
      enabled: !!env.GEMINI_API_KEY && searchCandidates(env).length > 0,
      limit: int(env.SEARCH_DAILY_LIMIT, 450),
    }),
    limitRow(env, snapshot, {
      key: 'search:tavily',
      group: 'search',
      provider: 'tavily',
      model: 'tavily',
      label: 'Tavily',
      period: SEARCH_PERIOD.tavily,
      enabled: !!env.TAVILY_API_KEY,
    }),
    limitRow(env, snapshot, {
      key: 'search:brave',
      group: 'search',
      provider: 'brave',
      model: 'brave',
      label: 'Brave Search',
      period: SEARCH_PERIOD.brave,
      enabled: !!env.BRAVE_API_KEY,
    }),
    limitRow(env, snapshot, {
      key: 'search:open',
      group: 'search',
      provider: 'open',
      model: 'open',
      label: 'Wikipedia + DuckDuckGo',
      period: SEARCH_PERIOD.open,
      enabled: true,
    }),
  ];

  // Google Search runs through the grounded Gemini models: when every one of them
  // is cooling down, the Google row shows that cooldown and its reason.
  const google = searches[0];
  const grounded = searchCandidates(env).map((item) => snapshot.entries[item.key]);
  const blocked = grounded.length > 0 && grounded.every((entry) => (entry?.until ?? 0) > snapshot.at);
  if (google.state !== 'off' && blocked) {
    const first = grounded.reduce((a, b) => ((a!.until ?? 0) <= (b!.until ?? 0) ? a : b))!;
    google.until = first.until;
    google.reason = first.reason;
    google.state = /daily|monthly|search not offered|unavailable|rejected/.test(first.reason ?? '') ? 'resting' : 'cooling';
  }

  return {
    at: snapshot.at,
    you: { used: ipUsed, limit: int(env.IP_DAILY_LIMIT, 200), resetsAt: nextReset('utc-day', snapshot.at) },
    // No grounding model configured: Google Search is not part of this setup at all.
    rows: [...cores, ...(searchCandidates(env).length ? searches : searches.slice(1))],
  };
}

function ledger(env: Env) {
  return env.LEDGER.get(env.LEDGER.idFromName('global'));
}

/* -------------------------------------------------------------------- http */

function allowedOrigin(origin: string, env: Env): boolean {
  return list(env.ALLOWED_ORIGINS).includes(origin);
}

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

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
  });
}

interface ChatBody {
  question: string;
  history: ChatTurn[];
  web: boolean;
  /** Ledger key or model id the visitor picked; tried first. */
  model?: string;
}

/** Validates the request body; only roles and text survive, so no system turn can be slipped in. */
function parseBody(raw: unknown): ChatBody | null {
  if (!raw || typeof raw !== 'object') return null;
  const { question, history, web, model } = raw as { question?: unknown; history?: unknown; web?: unknown; model?: unknown };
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
        .map((turn) => ({ role: turn.role, content: turn.content.slice(0, HISTORY_TURN_MAX_CHARS) }))
    : [];

  // Newest turns are kept whole; older ones drop off once the budget is spent.
  const kept: ChatTurn[] = [];
  let used = 0;
  for (const turn of [...turns].reverse()) {
    used += turn.content.length;
    if (used > HISTORY_MAX_CHARS) break;
    kept.unshift(turn);
  }

  return {
    question: trimmed,
    history: kept,
    web: web === true,
    model: typeof model === 'string' && model.length < 120 ? model : undefined,
  };
}

/** A follow-up like "and yesterday?" means nothing to a search engine on its own. */
function searchQuery(question: string, history: ChatTurn[]): string {
  if (question.length > 60) return question.slice(0, 300);
  const previous = [...history].reverse().find((turn) => turn.role === 'user')?.content ?? '';
  return `${previous.slice(0, 200)} ${question}`.trim();
}

/**
 * Prepends SyncBot's own event (route, model, sources, live limits) to the
 * provider's stream and relays the rest byte for byte.
 */
function relay(
  meta: unknown,
  upstream: ReadableStream<Uint8Array>,
  cors: Record<string, string>,
  ctx: ExecutionContext
): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  ctx.waitUntil(
    (async () => {
      const writer = writable.getWriter();
      await writer.write(new TextEncoder().encode(`event: syncbot\ndata: ${JSON.stringify(meta)}\n\n`));
      writer.releaseLock();
      await upstream.pipeTo(writable).catch(() => undefined);
    })()
  );
  return new Response(readable, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', ...cors },
  });
}

async function chat(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  cors: Record<string, string>
): Promise<Response> {
  if (!allowedOrigin(request.headers.get('Origin') ?? '', env)) {
    return json({ error: 'forbidden' }, 403, cors);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (env.RATE) {
    const { success } = await env.RATE.limit({ key: ip });
    if (!success) return json({ error: 'rate' }, 429, cors);
  }

  let body: ChatBody | null = null;
  try {
    body = parseBody(await request.json());
  } catch {
    body = null;
  }
  if (!body) return json({ error: 'bad_request' }, 400, cors);

  const { info } = profile;
  const knowledge = dossier();

  // Contact card, experience totals, "who are you": looked up, zero model calls.
  const looked = fastAnswer({
    profile,
    dossier: knowledge,
    question: body.question,
    history: body.history,
    modelLabel: chatCandidates(env).map((item) => item.label.replace(' · Groq', '')).join(', ') + ', on Groq',
    where: 'cloud',
  });
  if (looked) return json({ answer: looked, route: 'instant' }, 200, cors);

  const intent = classify({ profile, dossier: knowledge, question: body.question, history: body.history, forceWeb: body.web });

  const book = ledger(env);
  const { allowed, ipUsed, snapshot } = await book.begin(ip, int(env.IP_DAILY_LIMIT, 200));
  if (!allowed) return json({ error: 'daily_ip', limits: limitsView(env, snapshot, ipUsed) }, 429, cors);

  const now = Date.now();
  const cooling = (key: string) => (snapshot.entries[key]?.until ?? 0) > now;
  const settles: Settle[] = [];

  // His records ride along only when the question is about him.
  let records = '';
  if (intent.profile) {
    const lastAsked = body.history.filter((turn) => turn.role === 'user').slice(-2).map((turn) => turn.content);
    const picked = retrieve(knowledge.chunks, [body.question, ...lastAsked].join(' '), PROFILE_BUDGET_CHARS);
    records = `--- RELEVANT RECORDS ---\n\n${picked.map((item) => `[${item.topic}]\n${item.text}`).join('\n\n')}`;
  }

  const inputFor = (web: WebMode, sources: Source[]): CallInput => ({
    system: cloudSystemPrompt({
      fullName: info.full_name,
      firstName: info.first_name,
      site: info.website_domain_name || info.website_base_url,
      now: new Date(now),
      core: knowledge.core,
      records,
      web,
      sources,
      // Grounded answers are shown as Google returned them, with nothing appended.
      followups: web !== 'grounded',
    }),
    history: body!.history,
    question: body!.question,
    effort: intent.effort,
    code: intent.math,
  });

  // Our own daily cap per model (LIMITS), whatever the provider would still allow.
  const capped = (item: Candidate) => {
    const cap = configuredLimit(env, item.key, item.model, item.provider);
    return cap !== undefined && (snapshot.entries[item.key]?.used ?? 0) >= cap;
  };
  // The visitor's pick goes first; the rest stay as fallbacks, in order.
  const preferred = (candidates: Candidate[]) => {
    const pick = candidates.find((item) => item.key === body!.model || item.model === body!.model);
    return pick ? [pick, ...candidates.filter((item) => item !== pick)] : candidates;
  };

  const run = async (candidates: Candidate[], input: CallInput) => {
    for (const item of preferred(candidates)) {
      if (!hasKey(env, item.provider) || cooling(item.key) || capped(item)) continue;
      const attempt: Attempt = await call(env, item, input);
      settles.push({
        key: item.key,
        period: item.period,
        ok: attempt.ok,
        limit: attempt.ok ? attempt.limit : undefined,
        remaining: attempt.ok ? attempt.remaining : undefined,
        cooldownUntil: attempt.ok ? undefined : attempt.cooldownUntil,
        reason: attempt.ok ? undefined : attempt.reason,
      });
      if (attempt.ok) return { item, stream: attempt.stream };
      console.warn(`skipped ${item.key}: ${attempt.reason}`);
    }
    return null;
  };

  let web: WebMode = 'off';
  let sources: Source[] = [];
  let searchedWith: string | null = null;
  let result: Awaited<ReturnType<typeof run>> = null;

  if (intent.web) {
    // 1. Google Search grounding, while the free daily searches last.
    const googleUsed = snapshot.entries['search:google']?.used ?? 0;
    if (googleUsed < int(env.SEARCH_DAILY_LIMIT, 450) && !cooling('search:google')) {
      result = await run(searchCandidates(env), inputFor('grounded', []));
      if (result) {
        web = 'grounded';
        searchedWith = 'google';
        settles.push({ key: 'search:google', period: SEARCH_PERIOD.google, ok: true });
      }
    }

    // 2. Otherwise fetch results here and hand them to whichever core answers.
    if (!result) {
      const outcome = await webSearch(env, searchQuery(body.question, body.history), {
        news: intent.fresh,
        skip: (provider) => cooling(`search:${provider}`),
        onRefused: (error) =>
          settles.push({
            key: `search:${error.provider}`,
            period: SEARCH_PERIOD[error.provider],
            ok: false,
            cooldownUntil: error.daily ? nextReset(SEARCH_PERIOD[error.provider], now) : now + 60_000,
            reason: error.daily ? (error.provider === 'open' ? 'daily limit reached' : 'monthly limit reached') : 'outage',
          }),
      });
      sources = outcome.sources;
      web = sources.length ? 'results' : 'unavailable';
      searchedWith = sources.length ? outcome.provider : null;
      settles.push({ key: `search:${outcome.provider}`, period: SEARCH_PERIOD[outcome.provider], ok: sources.length > 0 });
    }
  }

  if (!result) result = await run(chatCandidates(env), inputFor(web, sources));

  const settled = await book.settle(settles);
  const limits = limitsView(env, settled, ipUsed);

  if (!result) return json({ error: 'quota', limits }, 429, cors);

  return relay(
    {
      route: web === 'grounded' || web === 'results' ? 'web' : intent.profile ? 'profile' : 'general',
      provider: result.item.provider,
      model: result.item.model,
      label: result.item.label,
      web,
      searchedWith,
      sources,
      effort: intent.effort,
      limits,
    },
    result.stream,
    cors,
    ctx
  );
}

async function status(request: Request, env: Env): Promise<Limits> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { ipUsed, snapshot } = await ledger(env).peek(ip);
  return limitsView(env, snapshot, ipUsed);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(request, env);
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (pathname === '/health' && request.method === 'GET') {
      const limits = await status(request, env);
      const ready = limits.rows.filter((row) => row.group === 'core' && row.state === 'ready');
      return json(
        {
          ok: true,
          available: ready.length > 0,
          label: ready[0]?.label ?? 'a cloud language model',
          search: limits.rows.some((row) => row.group === 'search' && row.state === 'ready'),
          records: dossier().recordCount,
          limits,
        },
        200,
        cors
      );
    }

    if (pathname === '/status' && request.method === 'GET') {
      return json(await status(request, env), 200, cors);
    }

    if (pathname === '/chat' && request.method === 'POST') return chat(request, env, ctx, cors);

    return json({ error: 'not_found' }, 404, cors);
  },
} satisfies ExportedHandler<Env>;
