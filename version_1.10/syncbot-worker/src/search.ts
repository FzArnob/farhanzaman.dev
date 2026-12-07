/**
 * Web search for when Google Search grounding is spent or unavailable.
 *
 * Sources, in order, each skipped when its key is missing or it is cooling down:
 *   tavily     — built for LLMs, returns clean page extracts (free monthly credits).
 *   brave      — independent web index (free monthly credits).
 *   open       — Wikipedia + DuckDuckGo Instant Answers: no key, no quota, always
 *                there. Encyclopaedic rather than news, but it never runs out.
 *
 * Whatever answers, the results are pasted into the prompt as numbered sources
 * and shown to the visitor as chips.
 */

import type { Env } from './env';

export interface Source {
  title: string;
  url: string;
  snippet: string;
  /** Publication date when the source gives one. */
  date?: string;
}

export type SearchProvider = 'tavily' | 'brave' | 'open';

export interface SearchOutcome {
  provider: SearchProvider;
  sources: Source[];
}

/** A provider refused (quota, key, outage). `daily` marks quota exhaustion. */
export class SearchError extends Error {
  constructor(
    readonly provider: SearchProvider,
    readonly daily: boolean,
    message: string
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 6_000;
const MAX_SOURCES = 5;
const SNIPPET_CHARS = 700;

function clip(text: string, max = SNIPPET_CHARS): string {
  const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function refused(provider: SearchProvider, status: number): SearchError {
  // 429 / 432 (Tavily's plan limit) / 402: spent until the next reset. 401/403: bad key.
  const daily = [401, 402, 403, 429, 432, 433].includes(status);
  return new SearchError(provider, daily, `${provider} answered ${status}`);
}

async function tavily(key: string, query: string, news: boolean): Promise<Source[]> {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      query,
      topic: news ? 'news' : 'general',
      search_depth: 'basic',
      max_results: MAX_SOURCES,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw refused('tavily', response.status);
  const body = (await response.json()) as {
    results?: { title?: string; url?: string; content?: string; published_date?: string }[];
  };
  return (body.results ?? [])
    .filter((item) => item.url && item.content)
    .map((item) => ({
      title: clip(item.title || item.url!, 140),
      url: item.url!,
      snippet: clip(item.content!),
      date: item.published_date || undefined,
    }));
}

async function brave(key: string, query: string, news: boolean): Promise<Source[]> {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', String(MAX_SOURCES));
  if (news) url.searchParams.set('freshness', 'pw');
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw refused('brave', response.status);
  const body = (await response.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string; age?: string }[] };
  };
  return (body.web?.results ?? [])
    .filter((item) => item.url && item.description)
    .map((item) => ({
      title: clip(item.title || item.url!, 140),
      url: item.url!,
      snippet: clip(item.description!),
      date: item.age || undefined,
    }));
}

/** Wikipedia full-text search, then the lead extract of the best pages. */
async function wikipedia(agent: string, query: string): Promise<Source[]> {
  const search = new URL('https://en.wikipedia.org/w/rest.php/v1/search/page');
  search.searchParams.set('q', query);
  search.searchParams.set('limit', '3');
  const headers = { 'Api-User-Agent': agent, 'User-Agent': agent };
  const response = await fetch(search, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) return [];
  const body = (await response.json()) as {
    pages?: { key: string; title: string; excerpt?: string; description?: string }[];
  };
  const pages = body.pages ?? [];

  const summaries = await Promise.all(
    pages.map(async (page) => {
      try {
        const summary = await fetch(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`,
          { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }
        );
        if (!summary.ok) return '';
        const data = (await summary.json()) as { extract?: string };
        return data.extract ?? '';
      } catch {
        return '';
      }
    })
  );

  return pages.map((page, index) => ({
    title: `${page.title} — Wikipedia`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.key)}`,
    snippet: clip(summaries[index] || `${page.description ?? ''} ${page.excerpt ?? ''}`),
  }));
}

/** DuckDuckGo's official Instant Answer API: a short abstract and a few related topics. */
async function duckduckgo(agent: string, query: string): Promise<Source[]> {
  const url = new URL('https://api.duckduckgo.com/');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('no_html', '1');
  url.searchParams.set('skip_disambig', '1');
  const response = await fetch(url, {
    headers: { 'User-Agent': agent },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return [];
  const body = (await response.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    Answer?: string;
    RelatedTopics?: { Text?: string; FirstURL?: string }[];
  };
  const sources: Source[] = [];
  if (body.AbstractText && body.AbstractURL) {
    sources.push({ title: body.Heading || 'DuckDuckGo', url: body.AbstractURL, snippet: clip(body.AbstractText) });
  }
  if (body.Answer) {
    sources.push({
      title: 'DuckDuckGo instant answer',
      url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
      snippet: clip(String(body.Answer)),
    });
  }
  for (const topic of body.RelatedTopics ?? []) {
    if (sources.length >= 3) break;
    if (topic.Text && topic.FirstURL) {
      sources.push({ title: clip(topic.Text, 90), url: topic.FirstURL, snippet: clip(topic.Text) });
    }
  }
  return sources;
}

async function open(agent: string, query: string): Promise<Source[]> {
  const [wiki, ddg] = await Promise.all([
    wikipedia(agent, query).catch(() => []),
    duckduckgo(agent, query).catch(() => []),
  ]);
  const seen = new Set<string>();
  return [...ddg, ...wiki]
    .filter((source) => {
      if (seen.has(source.url)) return false;
      seen.add(source.url);
      return true;
    })
    .slice(0, MAX_SOURCES);
}

/**
 * Tries each keyed provider that is not cooling down, then the open sources.
 * `onRefused` lets the caller put a spent provider on cooldown.
 */
export async function webSearch(
  env: Env,
  query: string,
  options: {
    news: boolean;
    skip: (provider: SearchProvider) => boolean;
    onRefused: (error: SearchError) => void;
  }
): Promise<SearchOutcome> {
  const agent = env.SEARCH_USER_AGENT || 'SyncBot/2.0 (portfolio chat assistant)';
  const keyed: [SearchProvider, string | undefined, typeof tavily][] = [
    ['tavily', env.TAVILY_API_KEY, tavily],
    ['brave', env.BRAVE_API_KEY, brave],
  ];

  for (const [provider, key, run] of keyed) {
    if (!key || options.skip(provider)) continue;
    try {
      const sources = await run(key, query, options.news);
      if (sources.length) return { provider, sources: sources.slice(0, MAX_SOURCES) };
    } catch (error) {
      options.onRefused(
        error instanceof SearchError ? error : new SearchError(provider, false, String(error))
      );
    }
  }

  return { provider: 'open', sources: await open(agent, query) };
}
