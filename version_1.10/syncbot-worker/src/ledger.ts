/**
 * One Durable Object that every isolate agrees with — the replacement for the
 * per-isolate "exhaustedUntil" hint. It keeps, per day:
 *
 *  - how many answers each model and search source has given (used / left);
 *  - which ones are cooling down after a 429, and until when, so no visitor
 *    waits on a request that is certain to fail;
 *  - how many questions each IP address has asked, so one visitor cannot spend
 *    the whole free allowance.
 *
 * The page's live "limits" panel is a view of `snapshot()`.
 *
 * Quotas reset on different clocks: Google at midnight Pacific, Groq and
 * OpenRouter at midnight UTC, Tavily and Brave monthly. Each key carries its own
 * period, so a counter rolls over exactly when the provider's does.
 */

import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

export type Period = 'pt-day' | 'utc-day' | 'utc-month';

export interface Settle {
  key: string;
  period: Period;
  /** The call succeeded — count one use. */
  ok: boolean;
  /** Provider-reported quota, when it sends rate-limit headers. */
  limit?: number;
  remaining?: number;
  /** Put the key on cooldown until this time (ms since epoch). */
  cooldownUntil?: number;
  reason?: string;
}

export interface UsageEntry {
  used: number;
  /** Provider-reported limit and remaining (Groq sends both on every reply). */
  limit?: number;
  remaining?: number;
  /** Cooling down until this time, when set. */
  until?: number;
  reason?: string;
  resetsAt: number;
}

export interface Snapshot {
  at: number;
  entries: Record<string, UsageEntry>;
}

interface Counter {
  period: string;
  used: number;
  limit?: number;
  remaining?: number;
}

interface Stored {
  counters: Record<string, Counter>;
  cooldowns: Record<string, { until: number; reason: string }>;
  periods: Record<string, Period>;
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

/* -------------------------------------------------------------- the object */

export class Ledger extends DurableObject<Env> {
  private stored: Stored = { counters: {}, cooldowns: {}, periods: {} };
  private ipDay = '';
  private ips = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.stored = (await ctx.storage.get<Stored>('ledger')) ?? this.stored;
    });
  }

  /** Counts the visitor's question (if allowed) and returns the current state. */
  async begin(ip: string, ipLimit: number): Promise<{ allowed: boolean; ipUsed: number; snapshot: Snapshot }> {
    const now = Date.now();
    const day = periodKey('utc-day', now);
    if (day !== this.ipDay) {
      this.ipDay = day;
      this.ips.clear();
    }
    const used = this.ips.get(ip) ?? 0;
    const allowed = ipLimit === 0 || used < ipLimit;
    if (allowed) this.ips.set(ip, used + 1);
    return { allowed, ipUsed: allowed ? used + 1 : used, snapshot: this.view(now) };
  }

  /** The current state plus how many questions `ip` has asked today, without counting one. */
  async peek(ip: string): Promise<{ ipUsed: number; snapshot: Snapshot }> {
    const now = Date.now();
    const sameDay = this.ipDay === periodKey('utc-day', now);
    return { ipUsed: sameDay ? (this.ips.get(ip) ?? 0) : 0, snapshot: this.view(now) };
  }

  /** Records the outcome of every attempt a request made, in one round trip. */
  async settle(entries: Settle[]): Promise<Snapshot> {
    const now = Date.now();
    for (const entry of entries) {
      this.stored.periods[entry.key] = entry.period;
      const current = periodKey(entry.period, now);
      let counter = this.stored.counters[entry.key];
      if (!counter || counter.period !== current) {
        counter = { period: current, used: 0 };
        this.stored.counters[entry.key] = counter;
      }
      if (entry.ok) counter.used += 1;
      if (entry.limit !== undefined) counter.limit = entry.limit;
      if (entry.remaining !== undefined) counter.remaining = entry.remaining;
      if (entry.cooldownUntil && entry.cooldownUntil > now) {
        this.stored.cooldowns[entry.key] = { until: entry.cooldownUntil, reason: entry.reason ?? 'limit' };
      } else if (entry.ok) {
        delete this.stored.cooldowns[entry.key];
      }
    }
    await this.ctx.storage.put('ledger', this.stored);
    return this.view(now);
  }

  async snapshot(): Promise<Snapshot> {
    return this.view(Date.now());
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
        limit: fresh ? counter.limit : undefined,
        remaining: fresh ? counter.remaining : undefined,
        until: cooling ? cooldown.until : undefined,
        reason: cooling ? cooldown.reason : undefined,
        resetsAt: nextReset(period, now),
      };
    }
    return { at: now, entries };
  }
}
