/**
 * One Durable Object that every isolate agrees with. It keeps, per day:
 *
 *  - pools: what each daily allowance has spent, in its own unit (Groq tokens,
 *    Workers AI neurons, OpenRouter requests), and what one answer costs on
 *    average, so "answers left" is an honest estimate;
 *  - models: how many answers each model gave, and which ones are cooling down
 *    after a refusal, so no visitor waits on a request that is certain to fail;
 *  - visitors: answers and web searches per identity (device, browser, machine
 *    on a network, and the network itself), in SQLite, so a restart or eviction
 *    never hands anyone a fresh allowance. Rows from earlier days are deleted
 *    the first time the ledger is touched after midnight UTC;
 *  - the key that signs visitor passes (see session.ts), made here once so no
 *    secret has to be configured;
 *  - the hour: answers given site-wide this hour, so a flood from many
 *    addresses cannot spend the whole day at once.
 *
 * Quotas reset on different clocks: Google at midnight Pacific, Groq,
 * OpenRouter and Workers AI at midnight UTC, Tavily and Brave monthly. Each key
 * carries its own period, so a counter rolls over exactly when the provider's does.
 */

import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

export type Period = 'pt-day' | 'utc-day' | 'utc-month';

export interface Settle {
  key: string;
  period: Period;
  /** The call succeeded: count one answer. */
  ok: boolean;
  /** The pool this model draws on, and units to charge it now (request-metered pools). */
  pool?: string;
  units?: number;
  /** Put the key on cooldown until this time (ms since epoch). */
  cooldownUntil?: number;
  reason?: string;
}

export interface UsageEntry {
  used: number;
  /** Cooling down until this time, when set. */
  until?: number;
  reason?: string;
  resetsAt: number;
}

export interface PoolEntry {
  /** Answers this pool gave today. */
  used: number;
  /** Units spent today (tokens, neurons or requests). */
  spent: number;
  /** Tokens actually used today (prompt and reply), whatever the unit. */
  tokens: number;
  /** The part of `spent` that came with a token count, for the units-per-token rate. */
  rated: number;
  /** Measured cost of one answer, in units; absent until one has been measured. */
  avg?: number;
  /** What the provider itself reports (OpenRouter's key endpoint). */
  live?: { limit: number; remaining: number; at: number };
}

export interface Snapshot {
  at: number;
  entries: Record<string, UsageEntry>;
  pools: Record<string, PoolEntry>;
}

export interface Visitor {
  used: number;
  limit: number;
  webUsed: number;
  webLimit: number;
  resetsAt: number;
  /** Everyone on the visitor's network together, against the network's own cap. */
  network?: { used: number; limit: number };
}

export interface BeginInput {
  /**
   * The visitor's own identities: device, browser, and machine on this
   * network. The highest count of them decides, so clearing storage, a private
   * window or a second browser on the same machine does not start a new day.
   */
  person: string[];
  /** The visitor's network (IPv4 address or IPv6 /64), with its own looser cap. */
  network: string;
  /** Answers one person may get a day: the hard limit. */
  daily: number;
  /** Answers one network may get a day, so many fake devices cannot add up. */
  networkDaily: number;
  webLimit: number;
  hourly: number;
  /** The question needs a web search: reserve one if the visitor has any left. */
  wantsWeb: boolean;
}

export interface BeginResult {
  allowed: boolean;
  /** Why not: this visitor's day is used up, their network's is, or the site's hour is. */
  reason?: 'visitor' | 'network' | 'busy';
  /** A web search was reserved for this question. */
  web: boolean;
  you: Visitor;
  snapshot: Snapshot;
}

interface Counter {
  period: string;
  used: number;
  spent: number;
  tokens?: number;
  rated?: number;
}

interface Stored {
  counters: Record<string, Counter>;
  cooldowns: Record<string, { until: number; reason: string }>;
  periods: Record<string, Period>;
  pools: Record<string, Counter>;
  avg: Record<string, number>;
  live: Record<string, { limit: number; remaining: number; at: number }>;
  hour: { key: string; n: number };
}

/* ------------------------------------------------------------------ clocks */

function zoneParts(at: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** The period a timestamp falls in, e.g. "pt-day:2026-12-05". */
export function periodKey(period: Period, at: number): string {
  if (period === 'pt-day') {
    const { year, month, day } = zoneParts(at, 'America/Los_Angeles');
    return `${period}:${year}-${month}-${day}`;
  }
  const date = new Date(at);
  if (period === 'utc-month') return `${period}:${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`;
  return `${period}:${date.toISOString().slice(0, 10)}`;
}

/** When the period containing `at` ends. */
export function nextReset(period: Period, at: number): number {
  const date = new Date(at);
  if (period === 'utc-day') {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  }
  if (period === 'utc-month') {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  }
  // Midnight in Los Angeles, whatever the DST offset is today.
  const local = zoneParts(at, 'America/Los_Angeles');
  const offset =
    Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) -
    Math.floor(at / 1000) * 1000;
  return Date.UTC(local.year, local.month - 1, local.day + 1) - offset;
}

const hourKey = (at: number) => new Date(at).toISOString().slice(0, 13);

/** How fast the average answer cost follows new measurements. */
const AVG_WEIGHT = 0.15;

/* -------------------------------------------------------------- the object */

export class Ledger extends DurableObject<Env> {
  private stored: Stored = {
    counters: {},
    cooldowns: {},
    periods: {},
    pools: {},
    avg: {},
    live: {},
    hour: { key: '', n: 0 },
  };
  private visitorDay = '';
  private signingKey = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Partial<Stored>>('ledger');
      // Older saves lack the newer fields: fill them in rather than lose the day.
      if (saved) this.stored = { ...this.stored, ...saved };
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS visitors (day TEXT NOT NULL, id TEXT NOT NULL, asks INTEGER NOT NULL DEFAULT 0, webs INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, id))'
      );
    });
  }

  /* -------------------------------------------------------------- visitors */

  private today(now: number): string {
    const day = periodKey('utc-day', now);
    if (day !== this.visitorDay) {
      this.visitorDay = day;
      this.ctx.storage.sql.exec('DELETE FROM visitors WHERE day <> ?', day);
    }
    return day;
  }

  private counts(day: string, ids: string[]): { asks: number; webs: number } {
    let asks = 0;
    let webs = 0;
    for (const id of ids) {
      const row = this.ctx.storage.sql
        .exec<{ asks: number; webs: number }>('SELECT asks, webs FROM visitors WHERE day = ? AND id = ?', day, id)
        .toArray()[0];
      if (row) {
        asks = Math.max(asks, row.asks);
        webs = Math.max(webs, row.webs);
      }
    }
    return { asks, webs };
  }

  private bump(day: string, ids: string[], asks: number, webs: number) {
    for (const id of ids) {
      this.ctx.storage.sql.exec(
        'INSERT INTO visitors (day, id, asks, webs) VALUES (?, ?, ?, ?) ON CONFLICT(day, id) DO UPDATE SET asks = MAX(asks + ?, 0), webs = MAX(webs + ?, 0)',
        day,
        id,
        Math.max(asks, 0),
        Math.max(webs, 0),
        asks,
        webs
      );
    }
  }

  /** Counts the visitor's question (if allowed) and returns the current state. */
  async begin(input: BeginInput): Promise<BeginResult> {
    const now = Date.now();
    const day = this.today(now);
    const { asks, webs } = this.counts(day, input.person);
    const shared = this.counts(day, [input.network]).asks;
    const you = (used: number, webUsed: number, networkUsed = shared): Visitor => ({
      used,
      limit: input.daily,
      webUsed,
      webLimit: input.webLimit,
      resetsAt: nextReset('utc-day', now),
      network: input.networkDaily > 0 ? { used: networkUsed, limit: input.networkDaily } : undefined,
    });

    if (asks >= input.daily) {
      return { allowed: false, reason: 'visitor', web: false, you: you(asks, webs), snapshot: this.view(now) };
    }
    if (input.networkDaily > 0 && shared >= input.networkDaily) {
      return { allowed: false, reason: 'network', web: false, you: you(asks, webs), snapshot: this.view(now) };
    }
    const hour = hourKey(now);
    if (this.stored.hour.key !== hour) this.stored.hour = { key: hour, n: 0 };
    if (input.hourly > 0 && this.stored.hour.n >= input.hourly) {
      return { allowed: false, reason: 'busy', web: false, you: you(asks, webs), snapshot: this.view(now) };
    }

    const web = input.wantsWeb && webs < input.webLimit;
    this.bump(day, [...input.person, input.network], 1, web ? 1 : 0);
    this.stored.hour.n += 1;
    await this.ctx.storage.put('ledger', this.stored);
    return { allowed: true, web, you: you(asks + 1, webs + (web ? 1 : 0), shared + 1), snapshot: this.view(now) };
  }

  /** The current state and this visitor's counts, without counting anything. */
  async peek(person: string[], network: string, daily: number, networkDaily: number, webLimit: number): Promise<{ you: Visitor; snapshot: Snapshot }> {
    const now = Date.now();
    const day = this.today(now);
    const { asks, webs } = this.counts(day, person);
    return {
      you: {
        used: asks,
        limit: daily,
        webUsed: webs,
        webLimit,
        resetsAt: nextReset('utc-day', now),
        network: networkDaily > 0 ? { used: this.counts(day, [network]).asks, limit: networkDaily } : undefined,
      },
      snapshot: this.view(now),
    };
  }

  /**
   * The key visitor passes are signed with: 32 random bytes, made on first use
   * and kept in storage, so passes stay valid across restarts and deploys.
   */
  async sessionKey(): Promise<string> {
    if (this.signingKey) return this.signingKey;
    let key = await this.ctx.storage.get<string>('session-key');
    if (!key) {
      key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
      await this.ctx.storage.put('session-key', key);
    }
    this.signingKey = key;
    return key;
  }

  /* ---------------------------------------------------------------- models */

  /**
   * Records the outcome of every attempt a request made, in one round trip.
   * `refund` gives the visitor their question back when nothing could answer it.
   */
  async settle(entries: Settle[], refund?: { ids: string[]; web: boolean }): Promise<Snapshot> {
    const now = Date.now();
    for (const entry of entries) {
      this.stored.periods[entry.key] = entry.period;
      const counter = this.counter(this.stored.counters, entry.key, entry.period, now);
      if (entry.ok) counter.used += 1;
      if (entry.ok && entry.pool) {
        const pool = this.counter(this.stored.pools, entry.pool, entry.period, now);
        pool.used += 1;
        if (entry.units) pool.spent += entry.units;
      }
      if (entry.cooldownUntil && entry.cooldownUntil > now) {
        this.stored.cooldowns[entry.key] = { until: entry.cooldownUntil, reason: entry.reason ?? 'limit' };
      } else if (entry.ok) {
        delete this.stored.cooldowns[entry.key];
      }
    }
    if (refund) {
      this.bump(this.today(now), refund.ids, -1, refund.web ? -1 : 0);
      if (this.stored.hour.key === hourKey(now)) this.stored.hour.n = Math.max(this.stored.hour.n - 1, 0);
    }
    await this.ctx.storage.put('ledger', this.stored);
    return this.view(now);
  }

  /**
   * Records a finished answer: its cost in the pool's unit (when the pool is
   * metered by cost) and the tokens it used, on the pool and on the model.
   */
  async spend(pool: string, key: string, period: Period, units: number, tokens: number): Promise<void> {
    const now = Date.now();
    const counter = this.counter(this.stored.pools, pool, period, now);
    counter.tokens = (counter.tokens ?? 0) + tokens;
    const model = this.counter(this.stored.counters, key, period, now);
    model.tokens = (model.tokens ?? 0) + tokens;
    if (units > 0) {
      counter.spent += units;
      counter.rated = (counter.rated ?? 0) + units;
      const previous = this.stored.avg[pool];
      this.stored.avg[pool] = previous ? previous * (1 - AVG_WEIGHT) + units * AVG_WEIGHT : units;
    }
    await this.ctx.storage.put('ledger', this.stored);
  }

  /** What the provider reports about a pool (OpenRouter's daily free-model count). */
  async setLive(pool: string, limit: number, remaining: number): Promise<void> {
    this.stored.live[pool] = { limit, remaining, at: Date.now() };
    await this.ctx.storage.put('ledger', this.stored);
  }

  async snapshot(): Promise<Snapshot> {
    return this.view(Date.now());
  }

  private counter(table: Record<string, Counter>, key: string, period: Period, now: number): Counter {
    const current = periodKey(period, now);
    let counter = table[key];
    if (!counter || counter.period !== current) {
      counter = { period: current, used: 0, spent: 0 };
      table[key] = counter;
    }
    counter.spent ??= 0;
    return counter;
  }

  private view(now: number): Snapshot {
    const entries: Record<string, UsageEntry> = {};
    const keys = new Set([...Object.keys(this.stored.counters), ...Object.keys(this.stored.cooldowns)]);
    for (const key of keys) {
      const period = this.stored.periods[key] ?? 'utc-day';
      const counter = this.stored.counters[key];
      const fresh = counter && counter.period === periodKey(period, now);
      const cooldown = this.stored.cooldowns[key];
      const cooling = cooldown && cooldown.until > now;
      entries[key] = {
        used: fresh ? counter.used : 0,
        until: cooling ? cooldown.until : undefined,
        reason: cooling ? cooldown.reason : undefined,
        resetsAt: nextReset(period, now),
      };
    }

    const pools: Record<string, PoolEntry> = {};
    const names = new Set([...Object.keys(this.stored.pools), ...Object.keys(this.stored.avg), ...Object.keys(this.stored.live)]);
    for (const name of names) {
      const counter = this.stored.pools[name];
      const fresh = counter && counter.period === periodKey('utc-day', now);
      const live = this.stored.live[name];
      pools[name] = {
        used: fresh ? counter.used : 0,
        spent: fresh ? counter.spent : 0,
        tokens: fresh ? (counter.tokens ?? 0) : 0,
        rated: fresh ? (counter.rated ?? 0) : 0,
        avg: this.stored.avg[name],
        // A count from before midnight UTC says nothing about today.
        live: live && periodKey('utc-day', live.at) === periodKey('utc-day', now) ? live : undefined,
      };
    }
    return { at: now, entries, pools };
  }
}
