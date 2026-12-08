/**
 * SyncBot's cloud core: a Cloudflare Worker in front of several free model
 * allowances, with live web search.
 *
 * Every /chat request must carry a visitor pass (session.ts): a signed token
 * the page gets from /session after a Cloudflare Turnstile check, naming its
 * device, machine and network. Then one question goes through:
 *
 *   1. fastAnswer   contact card, experience totals, "who are you": looked up,
 *                   zero model calls, and not counted against the visitor.
 *   2. classify     regexes decide whether it needs the web, his profile, and
 *                   how hard to think (router.ts).
 *   3. allowance    the visitor's 20 a day (counted on everything the pass
 *                   names), their network's share, and the site's hourly
 *                   ceiling (ledger.ts), so no one visitor or flood can spend
 *                   the day.
 *   4. web          Tavily / Brave / Wikipedia+DuckDuckGo results pasted into
 *                   the prompt, within the visitor's daily searches.
 *   5. answer       "Auto" picks the model whose daily allowance has the most
 *                   room, weighted a little for quality, which spreads load so
 *                   every free allowance is used up by the end of the day. A
 *                   model the visitor picked goes first; the rest stay behind it.
 *
 * Allowances are metered in the provider's own unit: Groq tokens (per model),
 * Workers AI neurons (one pool for the account), OpenRouter requests (one pool
 * for its free models). The stream's final usage event is read on the way
 * through, so the ledger charges what each answer really cost.
 *
 * The browser sends only the question, the recent conversation and the web
 * toggle. The prompt is built here, so this is not an open proxy for anyone's
 * prompts; portfolio.json is bundled at deploy time. Redeploy after editing it.
 */

import portfolioData from '../../data/portfolio.json';
import { fastAnswer } from '../../frontend/src/lib/syncbot/facts';
import { retrieve, type Dossier } from '../../frontend/src/lib/syncbot/knowledge';
import type { ChatTurn } from '../../frontend/src/lib/syncbot/prompt';
import type { Portfolio } from '../../frontend/src/site/data/types';
import type { Profile } from '../../frontend/src/types/profile';
import { int, list, prettyModel, type Budget, type Env } from './env';
import { nextReset, type Period, type Settle, type Snapshot, type Visitor } from './ledger';
import { cloudSystemPrompt, type WebMode } from './persona';
import { legacyProfile, portfolioDossier } from './portfolio';
import { call, openRouterAllowance, type Attempt, type Candidate, type CallInput, type ProviderId } from './providers';
import { classify, type Effort, type Intent } from './router';
import { webSearch, type SearchProvider, type Source } from './search';
import { identities, networkOf, parsePassRequest, PASS_TTL_MS, readPass, signPass, turnstilePassed, type Pass } from './session';

export { Ledger } from './ledger';

/* ------------------------------------------------------------------ limits */

/** Long enough for a code snippet; longer questions cost every model more. */
const QUESTION_MAX_CHARS = 2_000;
/**
 * The conversation window. Recent turns carry the context a follow-up needs;
 * older answers are cut to their opening, which is where the gist is.
 */
const HISTORY_MAX_TURNS = 6;
const HISTORY_USER_MAX_CHARS = 600;
const HISTORY_BOT_MAX_CHARS = 500;
const HISTORY_MAX_CHARS = 2_600;
/** Profile records pulled for a question about him: the best match always goes in whole. */
const PROFILE_BUDGET_CHARS = 2_800;
/** The longest reply, reasoning included, by how hard the question is. */
const MAX_TOKENS: Record<Effort, number> = { minimal: 300, low: 700, medium: 1_100, high: 1_800 };

/** Durations in the dossier are computed from "now"; refresh them hourly. */
const DOSSIER_TTL_MS = 60 * 60_000;
/** How often OpenRouter's own count of today's free requests is read. */
const LIVE_TTL_MS = 15 * 60_000;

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

const PROVIDER_NAME: Record<ProviderId, string> = {
  gemini: 'Google',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  'workers-ai': 'Cloudflare',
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

/** Groq meters each model on its own; Workers AI and OpenRouter share one allowance each. */
function poolOf(provider: ProviderId, model: string): string {
  return provider === 'groq' || provider === 'gemini' ? `${provider}:${model}` : provider;
}

function candidate(provider: ProviderId, model: string, grounded = false): Candidate {
  return {
    key: `${grounded ? 'gemini-search' : provider}:${model}`,
    pool: poolOf(provider, model),
    provider,
    model,
    label: `${prettyModel(model)} · ${PROVIDER_NAME[provider]}`,
    period: PERIOD[provider],
    grounded,
  };
}

/** Every answering model, including ones with no key (shown as off). */
function chatCandidates(env: Env): Candidate[] {
  return [
    ...list(env.GROQ_MODELS).map((model) => candidate('groq', model)),
    ...list(env.WORKERS_AI_MODELS).map((model) => candidate('workers-ai', model)),
    ...list(env.OPENROUTER_MODELS).map((model) => candidate('openrouter', model)),
    ...list(env.GEMINI_MODELS).map((model) => candidate('gemini', model)),
  ];
}

function searchCandidates(env: Env): Candidate[] {
  return list(env.GEMINI_SEARCH_MODELS).map((model) => candidate('gemini', model, true));
}

/* ------------------------------------------------------------------- pools */

function budgetOf(env: Env, pool: string): Budget | undefined {
  const table = env.BUDGETS ?? {};
  return table[pool] ?? table[pool.split(':')[0]];
}

interface PoolState {
  unit: Budget['unit'];
  /** Answers it can give in a whole day, and still today, at the measured cost per answer. */
  answersDaily: number;
  answersLeft: number;
  /** The provider's own number, not our estimate. */
  live: boolean;
  /** Tokens used today, and what the day's allowance comes to in tokens (token- and neuron-metered pools). */
  tokensUsed: number;
  tokensLimit?: number;
  /** Requests used today and allowed (request-metered pools). */
  requestsUsed?: number;
  requestsLimit?: number;
}

/** Neurons per token before any answer has been measured: about 12 neurons for 1,700 tokens. */
const NEURONS_PER_TOKEN = 0.0075;

/** Where a pool stands today, in answers. Null: no budget configured (not metered). */
function poolState(env: Env, snapshot: Snapshot, pool: string): PoolState | null {
  const budget = budgetOf(env, pool);
  if (!budget) return null;
  const entry = snapshot.pools[pool] ?? { used: 0, spent: 0, tokens: 0, rated: 0 };

  if (budget.unit === 'requests') {
    const live = entry.live;
    const daily = live ? Math.min(live.limit, budget.daily) : budget.daily;
    const left = Math.max(Math.min(daily - entry.used, live ? live.remaining : Infinity), 0);
    return {
      unit: budget.unit,
      answersDaily: daily,
      answersLeft: left,
      live: !!live,
      tokensUsed: entry.tokens,
      requestsUsed: daily - left,
      requestsLimit: daily,
    };
  }

  const perAnswer = Math.max(entry.avg ?? budget.perAnswer, 1);
  let answersDaily = Math.floor(budget.daily / perAnswer);
  let answersLeft = Math.floor(Math.max(budget.daily - entry.spent, 0) / perAnswer);
  if (budget.requests) {
    answersDaily = Math.min(answersDaily, budget.requests);
    answersLeft = Math.min(answersLeft, Math.max(budget.requests - entry.used, 0));
  }

  // Groq counts tokens itself. Workers AI counts neurons: the allowance is shown
  // as the tokens it buys at today's measured neurons-per-token rate.
  if (budget.unit === 'tokens') {
    return { unit: budget.unit, answersDaily, answersLeft, live: false, tokensUsed: Math.round(entry.spent), tokensLimit: budget.daily };
  }
  const rate = entry.tokens > 0 && entry.rated > 0 ? entry.rated / entry.tokens : NEURONS_PER_TOKEN;
  // Answers recorded before tokens were counted: their tokens, from what they cost.
  const tokensUsed = Math.round(entry.tokens + Math.max(entry.spent - entry.rated, 0) / rate);
  const tokensLimit = Math.round(budget.daily / rate / 1_000) * 1_000;
  return { unit: budget.unit, answersDaily, answersLeft, live: false, tokensUsed, tokensLimit };
}

/* --------------------------------------------------------------- choosing */

/** A light thumb on the scale for quality; room left matters more. */
const QUALITY: [RegExp, number][] = [
  [/gpt-oss-120b/, 1],
  [/qwen/, 0.95],
  [/gpt-oss-20b/, 0.95],
  [/glm/, 0.9],
  [/gemma/, 0.88],
  [/nemotron/, 0.82],
];

function weight(item: Candidate, intent: Intent): number {
  let value = QUALITY.find(([pattern]) => pattern.test(item.model))?.[1] ?? 0.8;
  // The smallest allowance, and the slowest: kept for when the others run low.
  if (item.provider === 'openrouter') value *= 0.75;
  // Maths and hard reasoning go to the strongest model while it has room.
  if (intent.effort === 'high' && /gpt-oss-120b/.test(item.model)) value *= 1.6;
  return value;
}

/**
 * Auto: every allowance resets at midnight, so the most answers come from
 * draining them all evenly. Each ready model scores (share of its day left) ×
 * (quality weight); the best goes first and the rest follow as fallbacks.
 */
function autoOrder(env: Env, snapshot: Snapshot, candidates: Candidate[], intent: Intent): Candidate[] {
  return candidates
    .map((item) => {
      const state = poolState(env, snapshot, item.pool);
      const share = state ? (state.answersDaily > 0 ? state.answersLeft / state.answersDaily : 0) : 0.5;
      return { item, score: share * weight(item, intent) };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

/* ------------------------------------------------------------- live limits */

export type LimitState = 'ready' | 'cooling' | 'resting' | 'off';

export interface LimitRow {
  key: string;
  group: 'core' | 'search';
  provider: string;
  label: string;
  /** Answers (or searches) given today. */
  used: number;
  /** Estimated answers in a day, and left today, for the allowance this row draws on. */
  limit?: number;
  left?: number;
  /** Rows with the same pool share one allowance: count it once. */
  pool?: string;
  /** Several models draw on this allowance. */
  shared?: boolean;
  /** Tokens used today against the day's allowance in tokens. */
  tokens?: { used: number; limit?: number };
  /** Requests used today against the allowance, where it is counted in requests. */
  requests?: { used: number; limit: number };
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
  you: Visitor;
  rows: LimitRow[];
}

function rowState(enabled: boolean, left: number | undefined, until: number | undefined, reason: string | undefined, at: number): LimitState {
  const cooling = !!until && until > at;
  if (!enabled) return 'off';
  if (left === 0 || (cooling && /daily|monthly|search not offered/.test(reason ?? ''))) return 'resting';
  return cooling ? 'cooling' : 'ready';
}

function coreRow(env: Env, snapshot: Snapshot, item: Candidate, shared: boolean): LimitRow {
  const entry = snapshot.entries[item.key];
  const state = poolState(env, snapshot, item.pool);
  const enabled = hasKey(env, item.provider);
  const until = entry?.until && entry.until > snapshot.at ? entry.until : undefined;
  return {
    key: item.key,
    group: 'core',
    provider: item.provider,
    label: item.label,
    used: entry?.used ?? 0,
    limit: state?.answersDaily,
    left: state?.answersLeft,
    pool: item.pool,
    shared,
    tokens: state ? { used: state.tokensUsed, limit: state.tokensLimit } : undefined,
    requests:
      state?.requestsLimit !== undefined ? { used: state.requestsUsed ?? 0, limit: state.requestsLimit } : undefined,
    live: state?.live ?? false,
    state: rowState(enabled, state?.answersLeft, until, entry?.reason, snapshot.at),
    until,
    reason: until ? entry?.reason : enabled ? undefined : 'no API key',
    resetsAt: entry?.resetsAt ?? nextReset(item.period, snapshot.at),
    period: item.period,
  };
}

function searchRow(
  env: Env,
  snapshot: Snapshot,
  row: { key: string; provider: string; label: string; period: Period; enabled: boolean; limit?: number }
): LimitRow {
  const entry = snapshot.entries[row.key];
  const used = entry?.used ?? 0;
  const configured = env.LIMITS?.[row.key];
  const limit = typeof configured === 'number' && configured > 0 ? configured : row.limit;
  const left = limit !== undefined ? Math.max(limit - used, 0) : undefined;
  const until = entry?.until && entry.until > snapshot.at ? entry.until : undefined;
  return {
    key: row.key,
    group: 'search',
    provider: row.provider,
    label: row.label,
    used,
    limit,
    left,
    live: false,
    state: rowState(row.enabled, left, until, entry?.reason, snapshot.at),
    until,
    reason: until ? entry?.reason : row.enabled ? undefined : 'no API key',
    resetsAt: entry?.resetsAt ?? nextReset(row.period, snapshot.at),
    period: row.period,
  };
}

function limitsView(env: Env, snapshot: Snapshot, you: Visitor): Limits {
  const candidates = chatCandidates(env);
  const members = (pool: string) => candidates.filter((item) => item.pool === pool).length;
  const cores = candidates.map((item) => coreRow(env, snapshot, item, members(item.pool) > 1));
  const searches: LimitRow[] = [
    ...(searchCandidates(env).length
      ? [
          searchRow(env, snapshot, {
            key: 'search:google',
            provider: 'google',
            label: 'Google Search (Gemini)',
            period: SEARCH_PERIOD.google,
            enabled: !!env.GEMINI_API_KEY,
            limit: int(env.SEARCH_DAILY_LIMIT, 450),
          }),
        ]
      : []),
    searchRow(env, snapshot, { key: 'search:tavily', provider: 'tavily', label: 'Tavily', period: SEARCH_PERIOD.tavily, enabled: !!env.TAVILY_API_KEY }),
    searchRow(env, snapshot, { key: 'search:brave', provider: 'brave', label: 'Brave Search', period: SEARCH_PERIOD.brave, enabled: !!env.BRAVE_API_KEY }),
    searchRow(env, snapshot, { key: 'search:open', provider: 'open', label: 'Wikipedia + DuckDuckGo', period: SEARCH_PERIOD.open, enabled: true }),
  ];
  return { at: snapshot.at, you, rows: [...cores, ...searches] };
}

function ledger(env: Env) {
  return env.LEDGER.get(env.LEDGER.idFromName('global'));
}

/** Reads OpenRouter's own count in the background when ours is stale. */
function refreshLive(env: Env, snapshot: Snapshot, ctx: ExecutionContext) {
  if (!list(env.OPENROUTER_MODELS).length || !env.OPENROUTER_API_KEY) return;
  const live = snapshot.pools.openrouter?.live;
  if (live && snapshot.at - live.at < LIVE_TTL_MS) return;
  ctx.waitUntil(
    openRouterAllowance(env).then((value) => (value ? ledger(env).setLive('openrouter', value.limit, value.remaining) : undefined))
  );
}

/* ---------------------------------------------------------------- visitors */

/** The pass this request carries, checked against the ledger's signing key. */
async function passOf(request: Request, env: Env): Promise<Pass | null> {
  return readPass(await ledger(env).sessionKey(), request);
}

/**
 * POST /session: a solved Turnstile check and the page's fingerprints in, a
 * signed visitor pass out. Rate-limited per network, so nobody can mint passes
 * (each one a fresh device id) in bulk.
 */
async function session(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!allowedOrigin(request.headers.get('Origin') ?? '', env)) return json({ error: 'forbidden' }, 403, cors);
  const network = networkOf(request);
  if (env.RATE) {
    const { success } = await env.RATE.limit({ key: `session:${network}` });
    if (!success) return json({ error: 'rate' }, 429, cors);
  }
  let body: ReturnType<typeof parsePassRequest> = null;
  try {
    body = parsePassRequest(await request.json());
  } catch {
    body = null;
  }
  if (!body) return json({ error: 'bad_request' }, 400, cors);
  if (!(await turnstilePassed(env, body.turnstile, request))) return json({ error: 'challenge' }, 403, cors);

  const expires = Date.now() + PASS_TTL_MS;
  const token = await signPass(await ledger(env).sessionKey(), {
    d: body.device,
    m: body.machine,
    b: body.browser,
    n: network,
    e: expires,
  });
  return json({ token, expires }, 200, cors);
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
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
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
  const { question, history, web, model } = raw as Record<string, unknown>;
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
        .map((turn) => ({
          role: turn.role,
          content: shorten(turn.content, turn.role === 'user' ? HISTORY_USER_MAX_CHARS : HISTORY_BOT_MAX_CHARS),
        }))
    : [];

  // Newest turns are kept; older ones drop off once the budget is spent.
  const kept: ChatTurn[] = [];
  let used = 0;
  for (const turn of [...turns].reverse()) {
    used += turn.content.length;
    if (used > HISTORY_MAX_CHARS) break;
    kept.unshift(turn);
  }
  // A conversation sent to a model must open with the visitor.
  while (kept.length && kept[0].role !== 'user') kept.shift();

  return {
    question: trimmed,
    history: kept,
    web: web === true,
    model: typeof model === 'string' && model.length < 120 ? model : undefined,
  };
}

/** The opening of a long turn, follow-up suggestions dropped. */
function shorten(text: string, max: number): string {
  const clean = text.replace(/\[\[followups\]\][^\n]*/gi, '').trim();
  return clean.length > max ? `${clean.slice(0, max).replace(/\s+\S*$/, '')} …` : clean;
}

/** A follow-up like "and yesterday?" means nothing to a search engine on its own. */
function searchQuery(question: string, history: ChatTurn[]): string {
  if (question.length > 60) return question.slice(0, 300);
  const previous = [...history].reverse().find((turn) => turn.role === 'user')?.content ?? '';
  return `${previous.slice(0, 200)} ${question}`.trim();
}

/* ------------------------------------------------------------------ meter */

interface Usage {
  prompt?: number;
  completion?: number;
  cached?: number;
  /** Streamed events seen: roughly one token each, when no usage is reported. */
  events: number;
}

function lastNumber(text: string, field: string): number | undefined {
  const pattern = new RegExp(`"${field}"\\s*:\\s*(\\d+)`, 'g');
  let found: number | undefined;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) found = Number(match[1]);
  return found;
}

/**
 * What a finished answer cost: tokens, as the provider counts them against its
 * limit, and units in the pool's own meter (0 where it is charged per request).
 */
function costOf(env: Env, item: Candidate, usage: Usage, promptChars: number): { tokens: number; units: number } {
  const prompt = usage.prompt ?? Math.ceil(promptChars / 3.8);
  const completion = usage.completion ?? usage.events;
  if (item.provider === 'openrouter') return { tokens: prompt + completion, units: 0 };
  if (item.provider === 'workers-ai') {
    const [input, output] = env.NEURON_PRICES?.[item.model] ?? [30_000, 60_000];
    return { tokens: prompt + completion, units: (prompt * input + completion * output) / 1_000_000 };
  }
  // Groq: cached prompt tokens do not count toward its limits.
  const tokens = Math.max(prompt - (usage.cached ?? 0), 0) + completion;
  return { tokens, units: tokens };
}

/**
 * Passes the provider's stream through byte for byte, keeping only its tail,
 * where the final usage event is. When the stream ends, `done` gets the counts.
 */
function metered(upstream: ReadableStream<Uint8Array>, done: (usage: Usage) => void): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  let tail = '';
  let events = 0;
  return upstream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        const text = decoder.decode(chunk, { stream: true });
        for (let at = text.indexOf('data:'); at >= 0; at = text.indexOf('data:', at + 5)) events += 1;
        tail = (tail + text).slice(-4_000);
      },
      flush() {
        done({
          prompt: lastNumber(tail, 'prompt_tokens'),
          completion: lastNumber(tail, 'completion_tokens'),
          cached: lastNumber(tail, 'cached_tokens'),
          events,
        });
      },
    })
  );
}

/**
 * Prepends SyncBot's own event (route, model, sources, live limits) to the
 * provider's stream and relays the rest.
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

/* -------------------------------------------------------------------- chat */

async function chat(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  cors: Record<string, string>
): Promise<Response> {
  if (!allowedOrigin(request.headers.get('Origin') ?? '', env)) {
    return json({ error: 'forbidden' }, 403, cors);
  }

  // No valid pass, no answer: the page fetches a new one and asks again.
  const pass = await passOf(request, env);
  if (!pass) return json({ error: 'session' }, 401, cors);
  const { person, network } = identities(pass);

  // Rapid-fire guard, before anything else is spent.
  if (env.RATE) {
    const { success } = await env.RATE.limit({ key: `dev:${pass.d}` });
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
    modelLabel: 'free open models (GPT-OSS and Qwen on Groq, GLM and Gemma on Cloudflare, more on OpenRouter), picked per question',
    where: 'cloud',
  });
  if (looked) return json({ answer: looked, route: 'instant' }, 200, cors);

  const intent = classify({ profile, dossier: knowledge, question: body.question, history: body.history, forceWeb: body.web });

  const book = ledger(env);
  const begun = await book.begin({
    person,
    network,
    daily: int(env.VISITOR_DAILY_LIMIT, 20),
    networkDaily: int(env.NETWORK_DAILY_LIMIT, 60),
    webLimit: int(env.VISITOR_WEB_LIMIT, 5),
    hourly: int(env.HOURLY_LIMIT, 0),
    wantsWeb: intent.web,
  });
  if (!begun.allowed) {
    return json(
      {
        error: begun.reason === 'busy' ? 'busy' : begun.reason === 'network' ? 'daily_network' : 'daily_ip',
        limits: limitsView(env, begun.snapshot, begun.you),
      },
      429,
      cors
    );
  }
  const { snapshot, you } = begun;
  refreshLive(env, snapshot, ctx);

  const now = Date.now();
  const cooling = (key: string) => (snapshot.entries[key]?.until ?? 0) > now;
  const settles: Settle[] = [];

  // His records ride along only when the question is about him.
  let records = '';
  if (intent.profile) {
    const lastAsked = body.history.filter((turn) => turn.role === 'user').slice(-2).map((turn) => turn.content);
    const picked = retrieve(knowledge.chunks, [body.question, ...lastAsked].join(' '), PROFILE_BUDGET_CHARS);
    records = `RECORDS:\n${picked.map((item) => `[${item.topic}]\n${item.text}`).join('\n\n')}`;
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
      followups: web !== 'grounded',
    }),
    history: body!.history,
    question: body!.question,
    effort: intent.effort,
    code: intent.math,
    maxTokens: MAX_TOKENS[intent.effort],
  });

  const ready = (item: Candidate) => {
    if (!hasKey(env, item.provider) || cooling(item.key)) return false;
    const state = poolState(env, snapshot, item.pool);
    return !state || state.answersLeft > 0;
  };
  // The visitor's pick goes first; Auto's order follows as fallbacks.
  const ordered = (candidates: Candidate[]) => {
    const auto = autoOrder(env, snapshot, candidates.filter(ready), intent);
    const pick = auto.find((item) => item.key === body!.model || item.model === body!.model);
    return pick ? [pick, ...auto.filter((item) => item !== pick)] : auto;
  };

  const run = async (candidates: Candidate[], input: CallInput) => {
    for (const item of ordered(candidates)) {
      const attempt: Attempt = await call(env, item, input);
      const pool = budgetOf(env, item.pool);
      settles.push({
        key: item.key,
        period: item.period,
        ok: attempt.ok,
        pool: item.pool,
        units: attempt.ok && pool?.unit === 'requests' ? 1 : undefined,
        cooldownUntil: attempt.ok ? undefined : attempt.cooldownUntil,
        reason: attempt.ok ? undefined : attempt.reason,
      });
      if (attempt.ok) return { item, stream: attempt.stream, promptChars: attempt.promptChars };
      console.warn(`skipped ${item.key}: ${attempt.reason}`);
    }
    return null;
  };

  let web: WebMode = 'off';
  let sources: Source[] = [];
  let searchedWith: string | null = null;
  let result: Awaited<ReturnType<typeof run>> = null;

  if (intent.web && !begun.web) {
    // This visitor has used today's searches: answer from memory, with that caveat.
    web = 'unavailable';
  } else if (intent.web) {
    // 1. Google Search grounding, while the free daily searches last (off unless configured).
    const googleUsed = snapshot.entries['search:google']?.used ?? 0;
    if (searchCandidates(env).length && googleUsed < int(env.SEARCH_DAILY_LIMIT, 450) && !cooling('search:google')) {
      result = await run(searchCandidates(env), inputFor('grounded', []));
      if (result) {
        web = 'grounded';
        searchedWith = 'google';
        settles.push({ key: 'search:google', period: SEARCH_PERIOD.google, ok: true });
      }
    }

    // 2. Otherwise fetch results here and hand them to whichever model answers.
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

  // Nothing could answer: the visitor keeps their question for later.
  const settled = await book.settle(settles, result ? undefined : { ids: [...person, network], web: begun.web });
  const refunded = <T extends { used: number }>(count: T): T => ({ ...count, used: Math.max(count.used - 1, 0) });
  const limits = limitsView(env, settled, result ? you : { ...refunded(you), network: you.network && refunded(you.network) });

  if (!result) return json({ error: 'quota', limits }, 429, cors);

  const { item, promptChars } = result;
  const stream = metered(result.stream, (usage) => {
    const { tokens, units } = costOf(env, item, usage, promptChars);
    ctx.waitUntil(book.spend(item.pool, item.key, item.period, units, tokens));
  });

  return relay(
    {
      route: web === 'grounded' || web === 'results' ? 'web' : intent.profile ? 'profile' : 'general',
      provider: item.provider,
      model: item.model,
      key: item.key,
      label: item.label,
      web,
      searchedWith,
      sources,
      effort: intent.effort,
      limits,
    },
    stream,
    cors,
    ctx
  );
}

/** The site's limits, and this visitor's own count when the request carries a pass. */
async function status(request: Request, env: Env, ctx: ExecutionContext): Promise<Limits> {
  const pass = await passOf(request, env);
  const person = pass ? identities(pass).person : [];
  const { you, snapshot } = await ledger(env).peek(
    person,
    `net:${networkOf(request)}`,
    int(env.VISITOR_DAILY_LIMIT, 20),
    int(env.NETWORK_DAILY_LIMIT, 60),
    int(env.VISITOR_WEB_LIMIT, 5)
  );
  refreshLive(env, snapshot, ctx);
  return limitsView(env, snapshot, you);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(request, env);
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (pathname === '/health' && request.method === 'GET') {
      const limits = await status(request, env, ctx);
      const ready = limits.rows.filter((row) => row.group === 'core' && row.state === 'ready');
      return json(
        {
          ok: true,
          available: ready.length > 0,
          label: ready[0]?.label ?? 'a cloud language model',
          search: limits.rows.some((row) => row.group === 'search' && row.state === 'ready'),
          records: dossier().recordCount,
          // Whether visitor passes need a solved Turnstile check (TURNSTILE_SECRET set).
          turnstile: !!env.TURNSTILE_SECRET,
          limits,
        },
        200,
        cors
      );
    }

    if (pathname === '/status' && request.method === 'GET') {
      return json(await status(request, env, ctx), 200, cors);
    }

    if (pathname === '/session' && request.method === 'POST') return session(request, env, cors);
    if (pathname === '/chat' && request.method === 'POST') return chat(request, env, ctx, cors);

    return json({ error: 'not_found' }, 404, cors);
  },
} satisfies ExportedHandler<Env>;
