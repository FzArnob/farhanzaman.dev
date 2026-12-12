/**
 * The site's one channel for analytics: every visitor action (site/track.ts)
 * and every SyncBot message is queued here and sent to backend/api/collect.php
 * in batches, so a long visit costs a handful of requests instead of hundreds.
 *
 * When a batch goes:
 *   - 30 items are waiting;
 *   - the oldest has waited 30 seconds (so a quiet visit is never held back);
 *   - the tab is hidden, switched away from, closed or navigated off: what is
 *     left goes with navigator.sendBeacon, which the browser delivers after
 *     the page is gone;
 *   - the page loads and finds items an earlier page could not send.
 *
 * Nothing is lost when something goes wrong:
 *   - the queue is mirrored to localStorage on every change, so a crash, a
 *     killed tab or a dead battery leaves it for the next visit to send;
 *   - a failed send (offline, server down) stays queued and is retried with
 *     backoff; one the server refuses as malformed is dropped;
 *   - a queue left by a closed tab is adopted by the next page after 2 minutes.
 * Every item carries an id made here and the server ignores ids it has, so
 * sending something twice (a retry, or a closing tab racing a normal send) is
 * harmless. Each item also carries its own time; the server corrects it for the
 * visitor's clock (see CollectModel).
 */

import { getApiHost, getProfileId, visitorId } from './api';

const MAX_ITEMS = 30;
const MAX_WAIT_MS = 30_000;
/** sendBeacon and keepalive requests may carry 64 KiB in all. */
const BEACON_BYTES = 60_000;
const FETCH_BYTES = 200_000;
const MAX_QUEUE = 1000;
const STALE_MS = 120_000;
const SESSION_IDLE_MS = 30 * 60_000;
const MAX_TEXT = 32_000;
const QUEUE_KEY = 'collect.q.';
const SESSION_KEY = 'collect.session';

/** A visitor action, in the tag vocabulary of site/track.ts. */
export interface CollectEvent {
  pg: string;
  f: string;
  a: string;
  x: string;
  path?: string;
  v?: number;
  d?: Record<string, unknown>;
}

/** One finished SyncBot message: the question, or the answer as it ended. */
export interface CollectMessage {
  chat: string;
  title: string;
  role: 'user' | 'bot';
  text: string;
  kind?: 'ASK' | 'WEB' | 'FOLLOWUP';
  model?: string;
  web?: boolean;
  src?: { title: string; url: string }[];
  fu?: string[];
  err?: boolean;
  stop?: boolean;
}

type Item = ({ k: 'e'; r?: string } & CollectEvent) | ({ k: 'm' } & CollectMessage);
type Queued = Item & { id: string; t: number; sid: string };

interface SessionState {
  id: string;
  last: number;
  ref: string;
  landed: boolean;
}

/** A short unique id: time, then 8 random characters. */
export function uid(): string {
  const random = new Uint32Array(2);
  crypto.getRandomValues(random);
  return Date.now().toString(36) + (random[0].toString(36) + random[1].toString(36)).slice(0, 8).padEnd(8, '0');
}

const tab = uid();
let queue: Queued[] = [];
let timer = 0;
let sending = false;
let failures = 0;
let startedAt = 0;
/** Whether this page load has begun a visit, so a later one knows it was not referred. */
let begunHere = false;

/* --------------------------------------------------------------- session */

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readSession(): SessionState | null {
  try {
    const state = JSON.parse(storage('session')?.getItem(SESSION_KEY) ?? 'null') as SessionState | null;
    return state && typeof state.id === 'string' ? state : null;
  } catch {
    return null;
  }
}

/** This tab's visit: a new one after 30 minutes without activity. Marks it active. */
function session(): SessionState {
  const store = storage('session');
  const now = Date.now();
  let state = readSession();
  if (!state || now - state.last > SESSION_IDLE_MS) {
    // The referrer belongs to the visit that began with this page load only.
    state = { id: uid(), last: now, ref: begunHere ? '' : document.referrer, landed: false };
  }
  begunHere = true;
  state.last = now;
  try {
    store?.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    /* private mode: the visit lasts as long as the page */
  }
  return state;
}

function saveSession(state: SessionState) {
  try {
    storage('session')?.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    /* fine */
  }
}

/** Where the visit came from, and the link's utm_ tags, for its first page view. */
function landing(state: SessionState): Record<string, unknown> {
  const data: Record<string, unknown> = { landing: 1 };
  const params = new URLSearchParams(window.location.search);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const value = params.get(key);
    if (value) data[key] = value.slice(0, 100);
  }
  state.landed = true;
  saveSession(state);
  return data;
}

/* ----------------------------------------------------------------- queue */

/** Queues a visitor action. Never throws: analytics must not break the page. */
export function collect(event: CollectEvent): void {
  try {
    const state = session();
    const item: Queued = { k: 'e', ...event, id: uid(), t: Date.now(), sid: state.id };
    if (event.a === 'PAGE_VIEW') {
      if (item.k === 'e') item.r = state.ref || 'direct';
      if (!state.landed) item.d = { ...(event.d ?? {}), ...landing(state) };
    }
    enqueue(item);
  } catch {
    /* best effort */
  }
}

/** Queues a SyncBot message. */
export function collectMessage(message: CollectMessage): void {
  try {
    const state = session();
    enqueue({ k: 'm', ...message, text: message.text.slice(0, MAX_TEXT), id: uid(), t: Date.now(), sid: state.id });
  } catch {
    /* best effort */
  }
}

function enqueue(item: Queued) {
  queue.push(item);
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  persist();
  // A full batch goes at once, unless sends are failing: then the backoff decides.
  if (queue.length >= MAX_ITEMS && !failures) void flush();
  else schedule();
}

/** The next send: when the oldest item turns 30 seconds old, later after failures. */
function schedule(delay?: number) {
  if (timer || !queue.length) return;
  const backoff = failures ? Math.min(5_000 * 2 ** (failures - 1), 300_000) : 0;
  const wait = delay ?? Math.max(backoff, MAX_WAIT_MS - (Date.now() - Math.min(...queue.map((item) => item.t))));
  timer = window.setTimeout(() => {
    timer = 0;
    void flush();
  }, Math.max(0, wait));
}

function cancel() {
  window.clearTimeout(timer);
  timer = 0;
}

function envelope(items: Queued[]): string {
  // Read, not touched: sending is not the visitor doing something.
  const state = readSession();
  return JSON.stringify({
    v: 1,
    p: getProfileId(),
    vid: visitorId(),
    sent: Date.now(),
    ctx: {
      sr: `${window.screen.width}x${window.screen.height}`,
      cd: window.screen.colorDepth || 0,
      tzo: new Date().getTimezoneOffset(),
      lang: navigator.language || '',
      ref: state?.ref || 'direct',
    },
    e: items.filter((item) => item.k === 'e').map(({ k: _k, ...rest }) => rest),
    m: items.filter((item) => item.k === 'm').map(({ k: _k, ...rest }) => rest),
  });
}

const encoder = new TextEncoder();

/** The server takes at most this many messages in one batch (CollectModel::MAX_MESSAGES). */
const MAX_MESSAGES = 60;

/**
 * Items from the front of the queue, in order: at most $limit, at most 60
 * messages, within $bytes (at least one item, if $atLeastOne).
 */
function take(items: Queued[], limit: number, bytes: number, atLeastOne: boolean): Queued[] {
  const out: Queued[] = [];
  let size = 300;
  let messages = 0;
  for (const item of items) {
    if (out.length >= limit) break;
    if (item.k === 'm' && messages >= MAX_MESSAGES) break;
    const length = encoder.encode(JSON.stringify(item)).length + 1;
    if (size + length > bytes && (out.length || !atLeastOne)) break;
    out.push(item);
    size += length;
    if (item.k === 'm') messages++;
  }
  return out;
}

function drop(sent: Queued[]) {
  const ids = new Set(sent.map((item) => item.id));
  queue = queue.filter((item) => !ids.has(item.id));
}

function endpoint(): string {
  return getApiHost() + '/collect.php';
}

/** Sends one batch with fetch, and keeps going while there is a full batch waiting. */
async function flush(): Promise<void> {
  cancel();
  if (sending || !queue.length) return;
  if (!getApiHost()) {
    // The site's settings are still loading.
    schedule(2_000);
    return;
  }
  adopt();
  const batch = take(queue, MAX_ITEMS, FETCH_BYTES, true);
  sending = true;
  try {
    const response = await fetch(endpoint(), {
      method: 'POST',
      // text/plain: a simple request, with no preflight before it.
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: envelope(batch),
      // A server that never answers must not hold the queue: give up, try again later.
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok || response.status === 400 || response.status === 413) {
      // Stored, or refused as malformed: either way it must not be sent again.
      drop(batch);
      failures = 0;
    } else {
      failures++;
    }
  } catch {
    failures++;
  } finally {
    sending = false;
    persist();
  }
  if (!failures && queue.length >= MAX_ITEMS) void flush();
  else schedule();
}

/** The tab is going away (or into the background): send everything now. */
function flushHidden() {
  cancel();
  adopt();
  if (!queue.length || !getApiHost()) return;
  const beacon = typeof navigator.sendBeacon === 'function';
  let rest = queue.slice();
  while (rest.length) {
    const batch = take(rest, 300, BEACON_BYTES, false);
    if (!batch.length) break; // one item too large for a beacon: the next page sends it
    const body = envelope(batch);
    let accepted = false;
    try {
      accepted = beacon
        ? navigator.sendBeacon(endpoint(), new Blob([body], { type: 'text/plain;charset=UTF-8' }))
        : (void fetch(endpoint(), { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }), true);
    } catch {
      accepted = false;
    }
    if (!accepted) break; // the browser's beacon queue is full: keep the rest for later
    drop(batch);
    rest = rest.slice(batch.length);
  }
  persist();
}

/* --------------------------------------------------------------- storage */

/** Mirrors the queue to localStorage, under this page's own key. */
function persist() {
  const store = storage('local');
  if (!store) return;
  const key = QUEUE_KEY + tab;
  try {
    if (queue.length) store.setItem(key, JSON.stringify({ at: Date.now(), items: queue }));
    else store.removeItem(key);
  } catch {
    // Storage full: keep the newer half.
    queue = queue.slice(Math.floor(queue.length / 2));
    try {
      store.setItem(key, JSON.stringify({ at: Date.now(), items: queue }));
    } catch {
      /* the queue still lives in memory */
    }
  }
}

/** Takes over queues left by pages that are gone (untouched for 2 minutes). */
function adopt() {
  const store = storage('local');
  if (!store) return;
  const now = Date.now();
  const have = new Set(queue.map((item) => item.id));
  let found = false;
  for (let i = store.length - 1; i >= 0; i--) {
    const key = store.key(i);
    if (!key || !key.startsWith(QUEUE_KEY) || key === QUEUE_KEY + tab) continue;
    try {
      const saved = JSON.parse(store.getItem(key) ?? 'null') as { at: number; items: Queued[] } | null;
      if (saved && now - saved.at < STALE_MS) continue; // another open tab's: not ours to send
      for (const item of saved?.items ?? []) {
        if (item && typeof item.id === 'string' && !have.has(item.id)) {
          queue.push(item);
          have.add(item.id);
          found = true;
        }
      }
    } catch {
      /* unreadable: drop it */
    }
    store.removeItem(key);
  }
  if (found) {
    queue.sort((a, b) => a.t - b.t);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    persist();
  }
}

/** Starts the collector once, at boot. */
export function startCollector(): void {
  if (startedAt) return;
  startedAt = Date.now();
  // On window, so it runs after every listener on document: the page's own
  // "time on page" report is queued before the queue is sent.
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushHidden();
  });
  window.addEventListener('pagehide', flushHidden);
  window.addEventListener('online', () => {
    failures = 0;
    void flush();
  });
  // Whatever an earlier page left behind goes once this one has settled.
  window.setTimeout(() => {
    adopt();
    if (queue.length) schedule(0);
  }, 3_000);
}
