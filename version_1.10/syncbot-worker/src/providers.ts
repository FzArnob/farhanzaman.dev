/**
 * The free model cores, and one way of calling each:
 *
 *   groq        OpenAI-compatible, very fast. 200K tokens a day per model.
 *   workers-ai  Cloudflare's own allowance: 10,000 neurons a day for the account.
 *   openrouter  OpenAI-compatible, ":free" models; one daily request count.
 *   gemini      Google AI Studio (off unless configured).
 *
 * Every call either returns a stream to pass straight to the browser or a
 * classified failure: how long that model should be left alone, and why.
 * Each call asks for as few tokens as the answer needs: a trimmed prompt, a
 * capped reply, and reasoning switched off or kept low, because thinking
 * tokens are billed like any others.
 */

import type { ChatTurn } from '../../frontend/src/lib/syncbot/prompt';
import { nextReset, type Period } from './ledger';
import type { Env } from './env';
import type { Effort } from './router';

export type ProviderId = 'gemini' | 'groq' | 'openrouter' | 'workers-ai';

export interface Candidate {
  /** Ledger key, e.g. "groq:openai/gpt-oss-20b" or "workers-ai:@cf/zai-org/glm-4.7-flash". */
  key: string;
  /** The daily allowance it draws on: "groq:<model>", "workers-ai" or "openrouter". */
  pool: string;
  provider: ProviderId;
  model: string;
  label: string;
  period: Period;
  /** Gemini with Google Search attached. */
  grounded: boolean;
}

export interface CallInput {
  system: string;
  history: ChatTurn[];
  question: string;
  effort: Effort;
  /** Attach code execution (maths). Gemini only. */
  code: boolean;
  /** The longest reply allowed, reasoning included. */
  maxTokens: number;
}

export type Attempt =
  /** `promptChars`: what was sent, to estimate tokens if the provider reports no usage. */
  | { ok: true; stream: ReadableStream<Uint8Array>; promptChars: number }
  | { ok: false; reason: string; cooldownUntil?: number };

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Per-provider prompt ceilings, in characters (about 4 per token). The
 * conversation window and profile records are already trimmed before this;
 * this is the last guard.
 */
const PROMPT_CHARS: Record<ProviderId, number> = {
  gemini: 30_000,
  groq: 10_000,
  openrouter: 12_000,
  'workers-ai': 10_000,
};

/* ----------------------------------------------------------------- shared */

type Message = { role: 'system' | 'user' | 'assistant'; content: string };

const size = (messages: Message[]) => messages.reduce((sum, message) => sum + message.content.length, 0);

/** System + history + question, cut to `maxChars`: oldest turns go first, then the system tail. */
function fitMessages(input: CallInput, maxChars: number): Message[] {
  const messages: Message[] = [
    { role: 'system', content: input.system },
    ...input.history.map((turn) => ({ role: turn.role, content: turn.content }) as Message),
    { role: 'user', content: input.question },
  ];
  while (size(messages) > maxChars && messages.length > 2) messages.splice(1, 1);
  const overflow = size(messages) - maxChars;
  if (overflow > 0) {
    messages[0].content = messages[0].content.slice(0, Math.max(messages[0].content.length - overflow, 2_000));
  }
  return messages;
}

function seconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Turns an HTTP failure into a cooldown. `dailyPattern` spots "you're done for today" bodies. */
function failure(
  status: number,
  body: string,
  period: Period,
  retryAfter: number | undefined,
  dailyPattern: RegExp
): Attempt {
  const now = Date.now();
  // Visible in `npm run tail` and the dashboard logs; bodies never contain the key.
  console.warn(`provider refused: ${status} ${body.slice(0, 400)}`);
  if (status === 429 || status === 402) {
    if (status === 402 || dailyPattern.test(body)) {
      return { ok: false, reason: 'daily limit reached', cooldownUntil: nextReset(period, now) };
    }
    return { ok: false, reason: 'per-minute limit', cooldownUntil: now + (retryAfter ?? 60) * 1000 };
  }
  // A missing model or a rejected key will not fix itself within the hour.
  if (status === 401 || status === 403) {
    return { ok: false, reason: 'key rejected', cooldownUntil: now + 12 * 3_600_000 };
  }
  if (status === 404) {
    return { ok: false, reason: 'model unavailable', cooldownUntil: now + 12 * 3_600_000 };
  }
  if (status >= 500) return { ok: false, reason: `outage (${status})`, cooldownUntil: now + 30_000 };
  // 400/413/422: this request, not the model — try the next one without a cooldown.
  return { ok: false, reason: `rejected (${status})` };
}

/* ----------------------------------------------------------------- gemini */

function thinkingConfig(model: string, effort: Effort): Record<string, unknown> {
  if (/gemini-2\./.test(model)) {
    const budgets: Record<Effort, number> = { minimal: 0, low: 0, medium: 2_048, high: 8_192 };
    return { thinkingBudget: budgets[effort] };
  }
  // 3.8 Flash and the Gemini 4 family have no "minimal" level.
  const level = effort === 'minimal' && /gemini-(3\.8|4)/.test(model) ? 'low' : effort;
  return { thinkingLevel: level };
}

function geminiContents(history: ChatTurn[], question: string) {
  const contents: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const turn of [...history, { role: 'user' as const, content: question }]) {
    const role = turn.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += `\n\n${turn.content}`;
    else contents.push({ role, parts: [{ text: turn.content }] });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  return contents;
}

async function callGemini(env: Env, candidate: Candidate, input: CallInput): Promise<Attempt> {
  if (!env.GEMINI_API_KEY) return { ok: false, reason: 'no key' };
  const messages = fitMessages(input, PROMPT_CHARS.gemini);
  const promptChars = size(messages);
  const system = messages[0].content;
  const history = messages.slice(1, -1) as ChatTurn[];

  const send = async (withCode: boolean) => {
    const tools: Record<string, unknown>[] = [];
    if (candidate.grounded) tools.push({ google_search: {} });
    else if (withCode) tools.push({ code_execution: {} });

    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: input.maxTokens,
      thinkingConfig: thinkingConfig(candidate.model, input.effort),
    };
    // Gemini 3.6+ and 4 ignore sampling settings and warn about them.
    if (/gemini-2\./.test(candidate.model)) generationConfig.temperature = 0.7;

    return fetch(`${GEMINI_BASE}/${encodeURIComponent(candidate.model)}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: geminiContents(history, input.question),
        ...(tools.length ? { tools } : {}),
        generationConfig,
      }),
    });
  };

  let response = await send(input.code);
  // A model that does not take the code tool still answers maths without it.
  if (response.status === 400 && input.code && !candidate.grounded) response = await send(false);
  if (response.ok && response.body) return { ok: true, stream: response.body, promptChars };

  const body = await response.text().catch(() => '');
  const retry = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  const result = failure(response.status, body, candidate.period, retry ? Number(retry[1]) : undefined, /PerDay|per day|daily/i);
  // Grounding refused on this model or tier: no point retrying it today.
  if (!result.ok && candidate.grounded && response.status === 400 && /search|ground|tool/i.test(body)) {
    return { ok: false, reason: 'search not offered on this tier', cooldownUntil: nextReset(candidate.period, Date.now()) };
  }
  return result;
}

/* ------------------------------------------------------ openai-compatible */

/**
 * Ways to keep reasoning short, most frugal first. A model that rejects one
 * (400) is asked again with the next; the last is always "no extras".
 */
function reasoningOptions(provider: ProviderId, model: string, effort: Effort): Record<string, unknown>[] {
  const hard = effort === 'high';
  if (provider === 'groq') {
    if (/gpt-oss/.test(model)) return [{ reasoning_effort: hard ? 'medium' : 'low', include_reasoning: false }, {}];
    if (/qwen/.test(model)) {
      return hard
        ? [{ reasoning_format: 'hidden' }, {}]
        : [{ reasoning_effort: 'none' }, { reasoning_format: 'hidden' }, {}];
    }
    return [{}];
  }
  if (provider === 'openrouter') {
    // Free reasoning models can spend the whole reply thinking and send back nothing:
    // thinking stays off unless the question is hard.
    return hard
      ? [{ reasoning: { effort: 'medium', exclude: true } }, {}]
      : [{ reasoning: { enabled: false } }, { reasoning: { effort: 'low', exclude: true } }, {}];
  }
  return [{}];
}

async function callOpenAICompatible(env: Env, candidate: Candidate, input: CallInput): Promise<Attempt> {
  const groq = candidate.provider === 'groq';
  const key = groq ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, reason: 'no key' };

  const messages = fitMessages(input, PROMPT_CHARS[candidate.provider]);
  const send = (extras: Record<string, unknown>) =>
    fetch(groq ? GROQ_URL : OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        ...(groq ? {} : { 'X-Title': 'SyncBot' }),
      },
      body: JSON.stringify({
        model: candidate.model,
        messages,
        stream: true,
        // The last event then carries real token counts, which the ledger charges.
        stream_options: { include_usage: true },
        max_tokens: input.maxTokens,
        temperature: 0.6,
        ...extras,
      }),
    });

  let response: Response | null = null;
  for (const extras of reasoningOptions(candidate.provider, candidate.model, input.effort)) {
    response = await send(extras);
    if (response.status !== 400) break;
    await response.body?.cancel();
  }
  response ??= await send({});

  if (response.ok && response.body) return { ok: true, stream: response.body, promptChars: size(messages) };

  const body = await response.text().catch(() => '');
  return failure(
    response.status,
    body,
    candidate.period,
    seconds(response.headers.get('retry-after')),
    /per day|\bRPD\b|\bTPD\b|daily|free-models-per-day/i
  );
}

/**
 * OpenRouter's own count of today's free-model requests for this key, so the
 * panel shows the real number (50 a day, or 1,000 once credit has been bought).
 */
export async function openRouterAllowance(env: Env): Promise<{ limit: number; remaining: number } | null> {
  if (!env.OPENROUTER_API_KEY) return null;
  try {
    const response = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: { free_model_daily_requests?: { limit?: number; remaining?: number } } };
    const daily = body.data?.free_model_daily_requests;
    if (typeof daily?.limit !== 'number' || typeof daily.remaining !== 'number') return null;
    return { limit: daily.limit, remaining: daily.remaining };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------- workers ai */

/** Thinking off where the model allows it; gpt-oss cannot, so it thinks briefly. */
function workersAIExtras(model: string, effort: Effort): Record<string, unknown> {
  if (/gpt-oss/.test(model)) return { reasoning_effort: effort === 'high' ? 'medium' : 'low' };
  return { chat_template_kwargs: { enable_thinking: effort === 'high' } };
}

async function callWorkersAI(env: Env, candidate: Candidate, input: CallInput): Promise<Attempt> {
  const messages = fitMessages(input, PROMPT_CHARS['workers-ai']);
  const run = (extras: Record<string, unknown>) =>
    env.AI.run(candidate.model as keyof AiModels, {
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: input.maxTokens,
      temperature: 0.6,
      ...extras,
    } as never) as unknown as Promise<ReadableStream<Uint8Array>>;

  try {
    let stream: ReadableStream<Uint8Array>;
    try {
      stream = await run(workersAIExtras(candidate.model, input.effort));
    } catch (error) {
      // An option this model does not take: ask once more with none.
      if (!/valid|schema|unknown|unexpected|5006/i.test(String(error))) throw error;
      stream = await run({});
    }
    return { ok: true, stream, promptChars: size(messages) };
  } catch (error) {
    const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    if (/4006|neurons?\b|daily free allocation/i.test(text)) {
      return { ok: false, reason: 'daily limit reached', cooldownUntil: nextReset('utc-day', Date.now()) };
    }
    if (/5007|no such model|not found/i.test(text)) {
      return { ok: false, reason: 'model unavailable', cooldownUntil: Date.now() + 12 * 3_600_000 };
    }
    console.error('workers-ai', error);
    return { ok: false, reason: 'outage', cooldownUntil: Date.now() + 30_000 };
  }
}

/* ----------------------------------------------------------------- entry */

export function call(env: Env, candidate: Candidate, input: CallInput): Promise<Attempt> {
  switch (candidate.provider) {
    case 'gemini':
      return callGemini(env, candidate, input);
    case 'groq':
    case 'openrouter':
      return callOpenAICompatible(env, candidate, input);
    default:
      return callWorkersAI(env, candidate, input);
  }
}
