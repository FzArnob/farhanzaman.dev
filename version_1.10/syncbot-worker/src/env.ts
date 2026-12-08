/**
 * Bindings, secrets and settings. Every model list is a comma-separated var in
 * wrangler.jsonc, so a model a provider retires is swapped by editing config,
 * not code. An ID that stops working is skipped (it gets a cooldown in the
 * ledger) until someone notices.
 *
 * Secrets (`wrangler secret put NAME`; `.dev.vars` locally):
 *   GROQ_API_KEY        console.groq.com: three open models, very fast.
 *   OPENROUTER_API_KEY  openrouter.ai: ":free" models only.
 *   GEMINI_API_KEY      Google AI Studio (off unless GEMINI_MODELS is set).
 *   TAVILY_API_KEY      tavily.com: web search.
 *   BRAVE_API_KEY       api.search.brave.com: web search fallback.
 *   TURNSTILE_SECRET    Cloudflare Turnstile secret key: every visitor pass
 *                       needs a solved check. Without it the check is off.
 * Workers AI needs no key: it is this account's own binding.
 */

import type { Ledger } from './ledger';

/**
 * One daily allowance, in the unit the provider meters:
 *   tokens    Groq: 200K tokens a day per model (cached prompt tokens are free).
 *   neurons   Workers AI: 10,000 a day, shared by every model on the account.
 *   requests  OpenRouter: one daily count shared by all ":free" models.
 */
export interface Budget {
  unit: 'tokens' | 'neurons' | 'requests';
  /** What we let ourselves spend per day, a little under the provider's limit. */
  daily: number;
  /** A second, request-count ceiling (Groq: 1,000 requests a day per model). */
  requests?: number;
  /** Starting guess for one answer's cost, until real answers have been measured. */
  perAnswer: number;
}

export interface Env {
  AI: Ai;
  LEDGER: DurableObjectNamespace<Ledger>;
  /** Per-device burst limit (Workers Rate Limiting). Optional: absent in some local setups. */
  RATE?: RateLimit;

  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  TAVILY_API_KEY?: string;
  BRAVE_API_KEY?: string;
  TURNSTILE_SECRET?: string;

  /** Gemini models for ordinary answers (empty: off). */
  GEMINI_MODELS: string;
  /** Gemini models with Google Search grounding (empty: off). */
  GEMINI_SEARCH_MODELS: string;
  GROQ_MODELS: string;
  OPENROUTER_MODELS: string;
  /** Workers AI text models, all drawing on the account's one neuron allowance. */
  WORKERS_AI_MODELS: string;

  /**
   * Daily allowances, keyed by pool: "groq:<model>" (one per Groq model),
   * "workers-ai" and "openrouter" (shared). OpenRouter's limit is also read
   * live from its key endpoint, and the tighter one wins.
   */
  BUDGETS: Record<string, Budget>;
  /** Workers AI prices: neurons per million [input, output] tokens. */
  NEURON_PRICES: Record<string, [number, number]>;
  /** Monthly search allowances: "search:tavily", "search:brave". */
  LIMITS?: Record<string, number>;
  /** Grounded searches allowed per day (Google's free allowance, minus a margin). */
  SEARCH_DAILY_LIMIT: string;

  /** Answers one person (device, browser, machine on a network) may get per day. The hard limit. */
  VISITOR_DAILY_LIMIT: string;
  /** Answers one network (IPv4 address or IPv6 /64) may get per day, across everyone on it. */
  NETWORK_DAILY_LIMIT: string;
  /** Web searches one visitor may run per day: the search allowances are monthly. */
  VISITOR_WEB_LIMIT: string;
  /** Answers the whole site may give per hour, so a flood cannot spend the day at once. */
  HOURLY_LIMIT: string;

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

/** "openai/gpt-oss-120b:free" → "GPT OSS 120B"; "@cf/zai-org/glm-4.7-flash" → "GLM 4.7 Flash". */
export function prettyModel(id: string): string {
  const base = id.split('/').pop()!.replace(/:free$/, '').replace(/-it$/, '').replace(/-a\d+b$/i, '');
  return base
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => {
      if (/^(gpt|oss|ai|llm|glm)$/i.test(word)) return word.toUpperCase();
      if (/^\d+(\.\d+)?[bm]$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}
