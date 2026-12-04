/**
 * Client for SyncBot's cloud core (version_1.07/syncbot-worker).
 *
 * The page sends only the question and the previous exchange; the Worker owns
 * retrieval and the prompt, and streams Workers AI's server-sent events back.
 * When the core is unreachable or has spent its free daily allocation, the page
 * falls back to the on-device model in engine.ts.
 */

import type { ChatTurn } from './prompt';

const CLOUD_URL = ((import.meta.env.VITE_SYNCBOT_URL as string | undefined) ?? '').replace(/\/+$/, '');

/** The free daily neuron allocation is spent; resets at 00:00 UTC. */
export class QuotaError extends Error {
  constructor() {
    super('The cloud core has used up its free allowance for today.');
    this.name = 'QuotaError';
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
  /** Human name of the model, e.g. "IBM Granite 4.0 Micro". */
  label: string;
}

/** Null when the core is unreachable, too slow, or out of allowance. */
export async function probeCloud(timeoutMs = 5000): Promise<CloudStatus | null> {
  if (!CLOUD_URL) return null;
  try {
    const response = await fetch(`${CLOUD_URL}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { ok?: boolean; available?: boolean; label?: string };
    if (!body.ok || body.available === false) return null;
    return { label: body.label || 'a cloud language model' };
  } catch {
    return null;
  }
}

/**
 * Some models emit a <think>…</think> block before answering. The Worker asks
 * them not to, but anything that slips through is not for the visitor.
 */
function visible(text: string): string {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trimStart();
}

/** One SSE `data:` payload → the text delta it carries, in either format Workers AI uses. */
function deltaOf(payload: string): string {
  try {
    const event = JSON.parse(payload) as {
      response?: string;
      choices?: { delta?: { content?: string | null }; text?: string }[];
    };
    return event.response ?? event.choices?.[0]?.delta?.content ?? event.choices?.[0]?.text ?? '';
  } catch {
    return '';
  }
}

/** Streams an answer, invoking `onDelta` with the full visible text so far. */
export async function askCloud(
  question: string,
  history: ChatTurn[],
  onDelta: (text: string) => void
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${CLOUD_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
    });
  } catch {
    throw new CloudUnavailableError('the cloud core could not be reached');
  }

  const type = response.headers.get('Content-Type') ?? '';

  if (!response.ok) {
    const body = type.includes('json')
      ? ((await response.json().catch(() => ({}))) as { error?: string })
      : {};
    if (response.status === 429 && body.error === 'quota') throw new QuotaError();
    if (response.status === 429) {
      throw new Error('that was a lot of questions in a row — give it a minute');
    }
    throw new CloudUnavailableError(`the cloud core answered ${response.status}`);
  }

  // Looked-up answers (contact, experience, off-topic) come back whole.
  if (type.includes('json')) {
    const body = (await response.json()) as { answer?: string };
    const answer = body.answer ?? '';
    onDelta(answer);
    return answer;
  }

  if (!response.body) throw new CloudUnavailableError('the cloud core sent an empty reply');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let raw = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    let changed = false;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      const delta = deltaOf(payload);
      if (delta) {
        raw += delta;
        changed = true;
      }
    }
    if (changed) onDelta(visible(raw));
  }
  return visible(raw).trim();
}
