/**
 * Client for SyncBot's cloud core (syncbot-worker).
 *
 * The page sends the question, the recent conversation and the web toggle; the
 * Worker picks the route and the model and streams the answer back. The stream
 * opens with one `event: syncbot` message (route, model, sources, live limits)
 * and then carries the provider's own server-sent events untouched, OpenAI-style
 * (Groq, OpenRouter, Workers AI) or Gemini's, which are parsed here.
 *
 * When every cloud core is spent, the page falls back to the on-device model
 * in engine.ts.
 */

import { visitorId } from '../api';
import type { ChatTurn } from './prompt';

const CLOUD_URL = ((import.meta.env.VITE_SYNCBOT_URL as string | undefined) ?? '').replace(/\/+$/, '');

/* ------------------------------------------------------------------ types */

export type LimitState = 'ready' | 'cooling' | 'resting' | 'off';

export interface LimitRow {
  key: string;
  group: 'core' | 'search';
  provider: string;
  label: string;
  used: number;
  /** Estimated answers a day, and left today, for the allowance this model draws on. */
  limit?: number;
  left?: number;
  /** Models with the same pool share one allowance. */
  pool?: string;
  shared?: boolean;
  /** Tokens used today against the day's allowance in tokens. */
  tokens?: { used: number; limit?: number };
  /** Requests used today against the allowance, where it is counted in requests. */
  requests?: { used: number; limit: number };
  live: boolean;
  state: LimitState;
  until?: number;
  reason?: string;
  resetsAt: number;
}

export interface Limits {
  at: number;
  /** This visitor's answers and web searches today. */
  you: { used: number; limit: number; webUsed?: number; webLimit?: number; resetsAt: number };
  rows: LimitRow[];
}

export type Route = 'instant' | 'profile' | 'general' | 'web';

export interface Source {
  title: string;
  url: string;
}

export interface CloudReply {
  /** Visible answer so far, with the follow-up line removed. */
  text: string;
  route?: Route;
  /** Human model name, e.g. "Gemini 3.8 Flash". */
  label?: string;
  /** Which search answered: "google", "tavily", "brave", "open". */
  searchedWith?: string | null;
  sources: Source[];
  /** Queries Google Search ran, when grounded. */
  queries: string[];
  /** Google's Search Suggestions widget (HTML). Must be shown with grounded answers. */
  searchHtml?: string;
  followups: string[];
  /** What the visitor should see while nothing has been written yet. */
  activity: 'connecting' | 'searching' | 'thinking' | 'running code' | 'writing';
  limits?: Limits;
}

/** Every cloud core is spent for now; the page moves to the on-device model. */
export class QuotaError extends Error {
  constructor(readonly limits?: Limits) {
    super('The cloud cores have used up their free allowance for now.');
    this.name = 'QuotaError';
  }
}

/** This visitor has asked their daily share of questions. */
export class DailyLimitError extends Error {
  constructor(readonly limits?: Limits) {
    super(`You have used today's ${limits?.you.limit ?? 'free'} questions. They reset at midnight UTC.`);
    this.name = 'DailyLimitError';
  }
}

/** The whole site has given its share of answers this hour. */
export class BusyError extends Error {
  constructor(readonly limits?: Limits) {
    super('SyncBot is very busy right now.');
    this.name = 'BusyError';
  }
}

/** The core could not be reached or failed upstream. */
export class CloudUnavailableError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'CloudUnavailableError';
  }
}

export function cloudConfigured(): boolean {
  return CLOUD_URL.length > 0;
}

export interface CloudStatus {
  label: string;
  /** At least one web search source is ready. */
  search: boolean;
  limits?: Limits;
}

/** Null when the core is unreachable, too slow, or every model is spent. */
export async function probeCloud(timeoutMs = 6000): Promise<CloudStatus | null> {
  if (!CLOUD_URL) return null;
  try {
    const response = await fetch(`${CLOUD_URL}/health?v=${encodeURIComponent(visitorId())}`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      ok?: boolean;
      available?: boolean;
      label?: string;
      search?: boolean;
      limits?: Limits;
    };
    if (!body.ok || body.available === false) return null;
    return { label: body.label || 'a cloud language model', search: body.search !== false, limits: body.limits };
  } catch {
    return null;
  }
}

/** Live usage for the limits panel. */
export async function fetchLimits(): Promise<Limits | null> {
  if (!CLOUD_URL) return null;
  try {
    const response = await fetch(`${CLOUD_URL}/status?v=${encodeURIComponent(visitorId())}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    return response.ok ? ((await response.json()) as Limits) : null;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- parsing */

const FOLLOWUP_MARK = '[[followups]]';

/**
 * A follow-up is sent back as the visitor's own question, so one that is
 * really the bot asking the visitor ("Would you like to know…?", "Which one
 * interests you?") would only start a loop. Those are dropped.
 */
const ASKS_THE_VISITOR =
  /^(would|do|did|are|were|shall|should|could|may|have)\s+(you|i)\b|^(want|wanna|need|like) (to|me|more|a|an|some)\b|^is there anything\b|\b(you(?:'d| would)? like|you want|you need|interests? you|you(?:'re| are)? (?:interested|curious)|you prefer|for you)\b/i;

/**
 * Splits the model's `[[followups]] a | b | c` line off the answer. While the
 * answer is still streaming, a half-written marker is hidden too, so the
 * visitor never sees "[[foll" flash at the end of a reply.
 */
export function splitFollowups(raw: string): { text: string; followups: string[] } {
  const lower = raw.toLowerCase();
  const at = lower.lastIndexOf(FOLLOWUP_MARK);
  if (at >= 0) {
    const followups = raw
      .slice(at + FOLLOWUP_MARK.length)
      .split('|')
      .map((item) => item.replace(/[`*]/g, '').trim())
      .filter((item) => item.length > 3 && !ASKS_THE_VISITOR.test(item))
      .slice(0, 3);
    return { text: raw.slice(0, at).replace(/[`\s]+$/, ''), followups };
  }
  const open = raw.lastIndexOf('[[');
  if (open >= 0 && FOLLOWUP_MARK.startsWith(lower.slice(open).trimEnd())) {
    return { text: raw.slice(0, open).replace(/[`\s]+$/, ''), followups: [] };
  }
  return { text: raw, followups: [] };
}

/** Some models emit a <think>…</think> block; it is not for the visitor. */
function visible(text: string): string {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trimStart();
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  executableCode?: { language?: string; code?: string };
  codeExecutionResult?: { outcome?: string; output?: string };
}

interface GeminiEvent {
  candidates?: {
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
    groundingMetadata?: {
      webSearchQueries?: string[];
      searchEntryPoint?: { renderedContent?: string };
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
    };
  }[];
  error?: { message?: string };
  // OpenAI-compatible (Groq, OpenRouter) and Workers AI
  choices?: { delta?: { content?: string | null }; text?: string }[];
  response?: string;
}

class ReplyBuilder {
  raw = '';
  reply: CloudReply = { text: '', sources: [], queries: [], followups: [], activity: 'connecting' };
  private blocked = false;

  meta(data: Record<string, unknown>) {
    const sources = (data.sources as Source[] | undefined) ?? [];
    this.reply = {
      ...this.reply,
      route: data.route as Route,
      label: data.label as string,
      searchedWith: (data.searchedWith as string | null) ?? null,
      sources: sources.map(({ title, url }) => ({ title, url })),
      limits: data.limits as Limits | undefined,
      activity: data.web === 'grounded' ? 'searching' : data.effort === 'high' ? 'thinking' : 'writing',
    };
  }

  event(data: GeminiEvent) {
    if (data.error) throw new CloudUnavailableError(data.error.message ?? 'the model stopped');

    const candidate = data.candidates?.[0];
    if (candidate) {
      for (const part of candidate.content?.parts ?? []) {
        if (part.thought) {
          this.reply.activity = 'thinking';
        } else if (part.executableCode?.code) {
          this.reply.activity = 'running code';
          const language = (part.executableCode.language ?? 'python').toLowerCase();
          this.raw += `\n\n\`\`\`${language === 'language_unspecified' ? 'python' : language}\n${part.executableCode.code.trim()}\n\`\`\`\n\n`;
        } else if (part.codeExecutionResult) {
          const output = (part.codeExecutionResult.output ?? '').trim() || part.codeExecutionResult.outcome || '';
          this.raw += `\n\`\`\`output\n${output}\n\`\`\`\n\n`;
        } else if (part.text) {
          this.raw += part.text;
          this.reply.activity = 'writing';
        }
      }
      const grounding = candidate.groundingMetadata;
      if (grounding) {
        if (grounding.webSearchQueries?.length) this.reply.queries = grounding.webSearchQueries;
        if (grounding.searchEntryPoint?.renderedContent) {
          this.reply.searchHtml = grounding.searchEntryPoint.renderedContent;
        }
        const chunks = (grounding.groundingChunks ?? [])
          .map((chunk) => chunk.web)
          .filter((web): web is { uri: string; title?: string } => !!web?.uri)
          .map((web) => ({ title: web.title || new URL(web.uri).hostname, url: web.uri }));
        if (chunks.length) this.reply.sources = chunks;
      }
      if (candidate.finishReason && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/.test(candidate.finishReason)) {
        this.blocked = true;
      }
      return;
    }

    const delta = data.response ?? data.choices?.[0]?.delta?.content ?? data.choices?.[0]?.text ?? '';
    if (delta) {
      this.raw += delta;
      this.reply.activity = 'writing';
    }
  }

  snapshot(final = false): CloudReply {
    const split = splitFollowups(visible(this.raw));
    let text = split.text;
    if (final && !text.trim() && this.blocked) text = 'I cannot help with that one — try asking it another way.';
    return { ...this.reply, text: final ? text.trim() : text, followups: final ? split.followups : [] };
  }
}

/* ------------------------------------------------------------------ entry */

export interface AskOptions {
  /** Force a live web search for this question. */
  web: boolean;
  /** Ledger key of the model the visitor picked; the worker tries it first. */
  model?: string;
  signal?: AbortSignal;
}

/**
 * Streams an answer, calling `onUpdate` with everything known so far. Resolves
 * with the final reply; if the visitor stops it, resolves with what had
 * arrived (the abort is not an error).
 */
export async function askCloud(
  question: string,
  history: ChatTurn[],
  options: AskOptions,
  onUpdate: (reply: CloudReply) => void
): Promise<CloudReply> {
  let response: Response;
  try {
    response = await fetch(`${CLOUD_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        history,
        web: options.web,
        model: options.model || undefined,
        visitor: visitorId() || undefined,
      }),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new CloudUnavailableError('the cloud core could not be reached');
  }

  const type = response.headers.get('Content-Type') ?? '';

  if (!response.ok) {
    const body = type.includes('json')
      ? ((await response.json().catch(() => ({}))) as { error?: string; limits?: Limits })
      : {};
    if (response.status === 429 && body.error === 'quota') throw new QuotaError(body.limits);
    if (response.status === 429 && body.error === 'daily_ip') throw new DailyLimitError(body.limits);
    if (response.status === 429 && body.error === 'busy') throw new BusyError(body.limits);
    if (response.status === 429) throw new Error('that was a lot of questions in a row — give it a minute');
    throw new CloudUnavailableError(`the cloud core answered ${response.status}`);
  }

  // Looked-up answers (contact, experience, "who are you") come back whole.
  if (type.includes('json')) {
    const body = (await response.json()) as { answer?: string };
    const reply: CloudReply = {
      text: body.answer ?? '',
      route: 'instant',
      label: 'instant lookup',
      sources: [],
      queries: [],
      followups: [],
      activity: 'writing',
    };
    onUpdate(reply);
    return reply;
  }

  if (!response.body) throw new CloudUnavailableError('the cloud core sent an empty reply');

  const builder = new ReplyBuilder();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let eventName = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      let changed = false;
      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (!line) {
          eventName = '';
          continue;
        }
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
          continue;
        }
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let data: unknown;
        try {
          data = JSON.parse(payload);
        } catch {
          continue;
        }
        if (eventName === 'syncbot') builder.meta(data as Record<string, unknown>);
        else builder.event(data as GeminiEvent);
        changed = true;
      }
      if (changed) onUpdate(builder.snapshot());
    }
  } catch (error) {
    // Stopped by the visitor: keep what arrived.
    if (!options.signal?.aborted) throw error;
  }

  const final = builder.snapshot(true);
  onUpdate(final);
  return final;
}
