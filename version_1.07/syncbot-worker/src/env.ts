/**
 * Bindings, secrets and settings. Every model list is a comma-separated var in
 * wrangler.jsonc, so a model Google or Groq retires is swapped by editing
 * config, not code — and an ID that stops working is simply skipped (it gets a
 * one-day cooldown in the ledger) until someone notices.
 *
 * Secrets (`wrangler secret put NAME`; `.dev.vars` locally). Only the first is
 * required; each optional one adds capacity or a search source:
 *   GEMINI_API_KEY      Google AI Studio key — the primary core and Google Search grounding.
 *   GROQ_API_KEY        console.groq.com — second core, very fast.
 *   OPENROUTER_API_KEY  openrouter.ai — third core, ":free" models.
 *   TAVILY_API_KEY      tavily.com — web search fallback built for LLMs.
 *   BRAVE_API_KEY       api.search.brave.com — another web search fallback.
 */

import type { Ledger } from './ledger';

export interface Env {
  AI: Ai;
  LEDGER: DurableObjectNamespace<Ledger>;
  /** Per-IP burst limit (Workers Rate Limiting). Optional: absent in some local setups. */
  RATE?: RateLimit;

  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  TAVILY_API_KEY?: string;
  BRAVE_API_KEY?: string;

  /** Gemini models tried in order for ordinary answers. */
  GEMINI_MODELS: string;
  /** Gemini models with free Google Search grounding, tried in order for web questions. */
  GEMINI_SEARCH_MODELS: string;
  GROQ_MODELS: string;
  OPENROUTER_MODELS: string;
  /** Workers AI model — the last cloud resort before the visitor's own GPU. */
  WORKERS_AI_MODEL: string;
  WORKERS_AI_LABEL: string;

  /**
   * Known daily (monthly for Tavily/Brave) limits, for the live limits panel.
   * Keyed by ledger key ("gemini:gemini-3.8-flash"), model id, or provider
   * ("groq"). Google does not report remaining quota through the API, so copy
   * the RPD figures from aistudio.google.com/rate-limit. Groq's are read live
   * from its response headers and need no entry.
   */
  LIMITS?: Record<string, number>;
  /** Grounded searches allowed per day (Google's free allowance, minus a margin). */
  SEARCH_DAILY_LIMIT: string;
  /** Questions one IP address may ask per day. */
  IP_DAILY_LIMIT: string;
  /** Comma-separated origins allowed to call /chat. */
  ALLOWED_ORIGINS: string;
  /** User-Agent for Wikipedia / DuckDuckGo, which ask API clients to identify themselves. */
  SEARCH_USER_AGENT?: string;
}

export function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function int(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/** "openai/gpt-oss-120b:free" → "GPT OSS 120B"; "gemini-3.8-flash" → "Gemini 3.8 Flash". */
export function prettyModel(id: string): string {
  const base = id.split('/').pop()!.replace(/:free$/, '').replace(/^@cf\//, '');
  return base
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => {
      if (/^(gpt|oss|ai|llm)$/i.test(word)) return word.toUpperCase();
      if (/^\d+(\.\d+)?[bm]$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}
