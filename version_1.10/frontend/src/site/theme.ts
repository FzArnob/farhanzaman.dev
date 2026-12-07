/**
 * Three looks over the same content:
 *   dark     night sky, glowing particles, smooth motion (the default)
 *   classic  an editorial print: paper, ink, serif type, unhurried reveals
 *   retro    8-bit: pixel display type, a navy/cyan/gold palette, square particles, stepped motion
 *
 * The choice lives on <html data-theme>, so CSS does most of the work. Switching
 * waits for the new fonts first (text is split by measured lines), then
 * re-mounts the page in place so every reveal runs in the new style.
 */

import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'classic' | 'retro';

export const THEMES: { id: Theme; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'classic', label: 'Classic' },
  { id: 'retro', label: 'Retro' },
];

const KEY = 'site.theme';
const FONTS: Record<Theme, { href: string; families: string[] } | null> = {
  dark: null,
  classic: {
    href: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..700&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400&display=swap',
    families: ['400 1em Fraunces', 'italic 400 1em Fraunces', '400 1em Newsreader'],
  },
  retro: {
    href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Pixelify+Sans:wght@400..700&family=Press+Start+2P&display=swap',
    families: ['1em "Press Start 2P"', '500 1em "Pixelify Sans"', '400 1em "IBM Plex Mono"'],
  },
};

function stored(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'classic' || value === 'retro' ? value : 'dark';
  } catch {
    return 'dark';
  }
}

let theme: Theme = typeof window === 'undefined' ? 'dark' : ((document.documentElement.dataset.theme as Theme) || stored());
let switching = false;
/** Scroll position to restore after a theme switch re-mounts the page. */
let keepScroll: number | null = null;
const listeners = new Set<() => void>();

export function currentTheme(): Theme {
  return theme;
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => theme
  );
}

/** Loads a theme's fonts and resolves once they can be measured. */
export function ensureFonts(next: Theme): Promise<void> {
  const fonts = FONTS[next];
  if (!fonts) return Promise.resolve();
  const id = `fonts-${next}`;
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = fonts.href;
    document.head.appendChild(link);
  }
  const wait = Promise.all(fonts.families.map((family) => document.fonts.load(family).catch(() => []))).then(() => undefined);
  // Never hang the switch on a slow font server.
  return Promise.race([wait, new Promise<void>((resolve) => window.setTimeout(resolve, 2500))]);
}

export async function setTheme(next: Theme): Promise<void> {
  if (next === theme || switching) return;
  switching = true;
  await ensureFonts(next);
  keepScroll = window.scrollY;
  const root = document.documentElement;
  root.classList.add('theme-switching');
  window.setTimeout(() => {
    root.dataset.theme = next;
    theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode */
    }
    listeners.forEach((listener) => listener());
    window.setTimeout(() => {
      root.classList.remove('theme-switching');
      switching = false;
    }, 60);
  }, 220);
}

export function nextTheme(): Theme {
  const index = THEMES.findIndex((item) => item.id === theme);
  return THEMES[(index + 1) % THEMES.length].id;
}

/** Read once by the page that re-mounts after a switch. */
export function takeKeptScroll(): number | null {
  const value = keepScroll;
  keepScroll = null;
  return value;
}
