/**
 * KaTeX, loaded from the CDN the first time an answer contains maths — the same
 * pattern engine.ts uses for WebLLM, so visitors who never ask a maths question
 * download nothing extra. Until it arrives the TeX source is shown as code.
 */

const VERSION = '0.16.11';
const BASE = `https://cdn.jsdelivr.net/npm/katex@${VERSION}/dist`;

interface KatexModule {
  renderToString(tex: string, options: { displayMode: boolean; throwOnError: boolean; output?: string }): string;
}

let loading: Promise<KatexModule> | null = null;
let katex: KatexModule | null = null;
const listeners = new Set<() => void>();

/** Already loaded, or null while it is on its way. */
export function katexNow(): KatexModule | null {
  return katex;
}

/** Starts the download (once) and calls `onReady` when KaTeX can render. */
export function loadKatex(onReady: () => void): void {
  if (katex) return;
  listeners.add(onReady);
  if (loading) return;

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `${BASE}/katex.min.css`;
  css.crossOrigin = 'anonymous';
  document.head.appendChild(css);

  // Held in a variable so Vite leaves the import alone at build time.
  const url = `${BASE}/katex.mjs`;
  loading = (import(/* @vite-ignore */ url) as Promise<{ default: KatexModule }>).then((module) => module.default);
  loading
    .then((loaded) => {
      katex = loaded;
      for (const listener of listeners) listener();
      listeners.clear();
    })
    .catch(() => {
      // Offline or blocked: the source stays visible as code, which is still readable.
      loading = null;
    });
}

const cache = new Map<string, string>();

/** HTML for `tex`, or null when KaTeX is not loaded yet. */
export function renderTex(tex: string, display: boolean): string | null {
  if (!katex) return null;
  const key = `${display ? 'D' : 'I'}${tex}`;
  let html = cache.get(key);
  if (html === undefined) {
    html = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
    if (cache.size > 500) cache.clear();
    cache.set(key, html);
  }
  return html;
}
