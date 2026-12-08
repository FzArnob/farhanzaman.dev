/**
 * Cloudflare Turnstile, loaded only when SyncBot needs a visitor pass. It runs
 * out of sight; a real person only sees it on the rare occasion Cloudflare
 * wants a click, and then it appears in a small card above the chat.
 *
 * VITE_TURNSTILE_SITEKEY is public. Without it no token is made, and the
 * Worker accepts that only while its own TURNSTILE_SECRET is unset.
 */

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      appearance?: 'always' | 'execute' | 'interaction-only';
      callback?: (token: string) => void;
      'error-callback'?: (code: string) => void;
      'expired-callback'?: () => void;
      'timeout-callback'?: () => void;
      'before-interactive-callback'?: () => void;
      'after-interactive-callback'?: () => void;
    }
  ): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = ((import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined) ?? '').trim();
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading: Promise<TurnstileApi> | null = null;

function load(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not start')));
    script.onerror = () => {
      loading = null;
      reject(new Error('Turnstile could not load'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export const turnstileConfigured = () => !!SITE_KEY;

/** A fresh single-use Turnstile token, or '' when the site has no key. */
export async function turnstileToken(timeoutMs = 60_000): Promise<string> {
  if (!SITE_KEY) return '';
  const api = await load();
  const host = document.createElement('div');
  host.className = 'turnstile-host';
  document.body.appendChild(host);

  return new Promise<string>((resolve, reject) => {
    let id = '';
    const finish = (fn: () => void) => {
      window.clearTimeout(timer);
      try {
        if (id) api.remove(id);
      } catch {
        /* already gone */
      }
      host.remove();
      fn();
    };
    const timer = window.setTimeout(() => finish(() => reject(new Error('the browser check took too long'))), timeoutMs);
    id = api.render(host, {
      sitekey: SITE_KEY,
      action: 'syncbot',
      appearance: 'interaction-only',
      callback: (token) => finish(() => resolve(token)),
      'error-callback': (code) => finish(() => reject(new Error(`the browser check failed (${code})`))),
      'expired-callback': () => finish(() => reject(new Error('the browser check expired'))),
      'timeout-callback': () => finish(() => reject(new Error('the browser check timed out'))),
      'before-interactive-callback': () => host.classList.add('is-asking'),
      'after-interactive-callback': () => host.classList.remove('is-asking'),
    });
  });
}
