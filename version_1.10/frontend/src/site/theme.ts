/**
 * Ten looks over the same content. Three are complete looks of their own:
 *   dark     night sky, glowing particles, smooth motion (the default)
 *   classic  an editorial print: paper, ink, serif type, unhurried reveals
 *   retro    console: one clean mono face, a navy/cyan/gold palette, fine square particles, crisp square frames
 * and seven build on one of them, keeping all its layout and component work
 * and adding their own colours, type, background, particle palette and details
 * (styles/skins.css):
 *   blueprint, neon, pcb, anime     on dark
 *   bauhaus, aurora, brutal         on classic
 *
 * The page carries both: <html data-theme> is the base look (what the rest of
 * the CSS and code read), <html data-skin> the look itself. Switching waits for
 * the new fonts first (text is split by measured lines), then re-mounts the
 * page in place so every reveal runs in the new style. The logo, the photo and
 * SyncBot keep their shapes in every look; the logo takes the look's colours.
 */

import { useSyncExternalStore } from 'react';
import { paintMark } from './mark';

export type BaseTheme = 'dark' | 'classic' | 'retro';
export type Theme = BaseTheme | 'blueprint' | 'neon' | 'pcb' | 'bauhaus' | 'aurora' | 'anime' | 'brutal';

/** A skin's particle palette: what the stage recolours its points to. */
export interface ParticleSkin {
  /** Most points (dark ink, or a light line on a dark ground). */
  ink: [number, number, number];
  /** The brightest points. */
  light: [number, number, number];
  /** Where the source colour was teal. */
  hot: [number, number, number];
  /** Where it was crimson. */
  cold: [number, number, number];
  /** Square points instead of round. */
  square?: boolean;
  /** Bigger, softer points that glow. */
  glow?: boolean;
  /** Small leaves, each at its own slowly turning angle, a share of them orange. */
  leaf?: boolean;
}

/** How the look's card in the picker is drawn: a mini page in that look. */
export interface ThemePreview {
  bg: string;
  fg: string;
  accent: string;
  /** The button's text colour on the accent. */
  onAccent: string;
  font: string;
  radius: string;
  /** Extra background layers: the look's signature decoration. */
  deco?: string;
  /** The card's border. */
  border?: string;
}

export interface ThemeInfo {
  id: Theme;
  label: string;
  base: BaseTheme;
  preview: ThemePreview;
  /** The swatch in the picker: background, then accent. */
  swatch: [string, string];
  /** The FZ mark's colours: its back stroke, then its front stroke (red, then teal, in the original). */
  mark: [string, string];
  fonts: { href: string; families: string[] } | null;
  particles?: ParticleSkin;
}

const GF = 'https://fonts.googleapis.com/css2?family=';
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const THEMES: ThemeInfo[] = [
  { id: 'dark', label: 'Dark', base: 'dark', preview: { bg: '#07090d', fg: '#e9edf3', accent: '#00d3b4', onAccent: '#07090d', font: "'Geist', system-ui, sans-serif", radius: '999px', deco: 'radial-gradient(80% 70% at 85% 30%, rgba(0,211,180,.28), transparent 60%), radial-gradient(60% 60% at 10% 100%, rgba(253,33,85,.18), transparent 60%)' }, swatch: ['#07090d', '#00d3b4'], mark: ['#fd2155', '#00d3b4'], fonts: null },
  {
    id: 'aurora',
    label: 'Aurora',
    base: 'classic',
    preview: { bg: '#f5f6fb', fg: '#14161f', accent: '#14161f', onAccent: '#ffffff', font: "'Bricolage Grotesque', sans-serif", radius: '999px', deco: 'radial-gradient(60% 55% at 85% 15%, rgba(185,166,255,.85), transparent 70%), radial-gradient(55% 50% at 70% 95%, rgba(127,240,221,.75), transparent 70%)' },
    swatch: ['#f5f6fb', '#6d4aff'],
    mark: ['#6d4aff', '#00a88f'],
    fonts: {
      href: `${GF}Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Inter:wght@400..700&display=swap`,
      families: ['700 1em "Bricolage Grotesque"', '400 1em Inter', '600 1em Inter'],
    },
    particles: { ink: rgb('#6d4aff'), light: rgb('#b9a6ff'), hot: rgb('#00b39a'), cold: rgb('#6d4aff'), glow: true },
  },
  {
    id: 'anime',
    label: 'Anime',
    base: 'dark',
    preview: {
      bg: '#0e0b08',
      fg: '#fff8ea',
      accent: '#ffcc1a',
      onAccent: '#0e0b08',
      font: "'M PLUS Rounded 1c', sans-serif",
      radius: '14px',
      // A red sun rising behind the torii, over warm black.
      deco: 'radial-gradient(circle at 50% 118%, #ff3b30 0 36%, transparent 37%)',
      border: '2px solid #ffcc1a',
    },
    swatch: ['#0e0b08', '#ffcc1a'],
    mark: ['#ff3b30', '#ffcc1a'],
    fonts: {
      href: `${GF}M+PLUS+Rounded+1c:wght@400;500;700;800&display=swap`,
      families: ['400 1em "M PLUS Rounded 1c"', '500 1em "M PLUS Rounded 1c"', '800 1em "M PLUS Rounded 1c"'],
    },
    particles: { ink: rgb('#ffcc1a'), light: rgb('#fff8ea'), hot: rgb('#ffcc1a'), cold: rgb('#ff3b30'), leaf: true },
  },
  {
    id: 'retro',
    label: 'Retro',
    base: 'retro',
    preview: { bg: '#1a1c2c', fg: '#f4f4f4', accent: '#ffcd75', onAccent: '#12131f', font: "'JetBrains Mono', monospace", radius: '0', deco: 'repeating-linear-gradient(0deg, rgba(255,255,255,.04) 0 1px, transparent 1px 3px)' },
    swatch: ['#1a1c2c', '#ffcd75'],
    mark: ['#ffcd75', '#73eff7'],
    fonts: { href: `${GF}JetBrains+Mono:ital,wght@0,400..800;1,400&display=swap`, families: ['400 1em "JetBrains Mono"', '700 1em "JetBrains Mono"'] },
  },
  {
    id: 'blueprint',
    label: 'Blueprint',
    base: 'dark',
    preview: { bg: '#0d3b8a', fg: '#eaf3ff', accent: '#eaf3ff', onAccent: '#0d3b8a', font: "'Space Grotesk', sans-serif", radius: '0', deco: 'linear-gradient(rgba(255,255,255,.12) 1px, transparent 1px) 0 0/12px 12px, linear-gradient(90deg, rgba(255,255,255,.12) 1px, transparent 1px) 0 0/12px 12px', border: '1px dashed rgba(234,243,255,.7)' },
    swatch: ['#0d3b8a', '#ffd166'],
    mark: ['#ffd166', '#ffffff'],
    fonts: {
      href: `${GF}Space+Grotesk:wght@400..700&family=JetBrains+Mono:wght@400..700&display=swap`,
      families: ['500 1em "Space Grotesk"', '700 1em "Space Grotesk"', '400 1em "JetBrains Mono"'],
    },
    particles: { ink: rgb('#cfe2ff'), light: rgb('#ffffff'), hot: rgb('#ffffff'), cold: rgb('#ffd166') },
  },
  {
    id: 'brutal',
    label: 'Brutalist',
    base: 'classic',
    preview: { bg: '#fbfbf7', fg: '#000000', accent: '#e7ff3d', onAccent: '#000000', font: "'Archivo Black', sans-serif", radius: '0', border: '3px solid #000' },
    swatch: ['#fbfbf7', '#e7ff3d'],
    mark: ['#ff4d00', '#000000'],
    fonts: {
      href: `${GF}Archivo+Black&family=JetBrains+Mono:wght@400..700&display=swap`,
      families: ['400 1em "Archivo Black"', '400 1em "JetBrains Mono"', '700 1em "JetBrains Mono"'],
    },
    particles: { ink: rgb('#000000'), light: rgb('#000000'), hot: rgb('#000000'), cold: rgb('#000000'), square: true },
  },
  {
    id: 'classic',
    label: 'Classic',
    base: 'classic',
    preview: { bg: '#f3eee4', fg: '#1b1916', accent: '#9b2335', onAccent: '#f3eee4', font: "'Fraunces', Georgia, serif", radius: '0', border: '1px solid #1b1916' },
    swatch: ['#f3eee4', '#9b2335'],
    mark: ['#9b2335', '#0f6b63'],
    fonts: {
      href: `${GF}Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..700&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400&display=swap`,
      families: ['400 1em Fraunces', 'italic 400 1em Fraunces', '400 1em Newsreader'],
    },
  },
  {
    id: 'neon',
    label: 'Neon Noir',
    base: 'dark',
    preview: { bg: '#0a0420', fg: '#fdf2ff', accent: '#ff3df2', onAccent: '#ffffff', font: "'Orbitron', sans-serif", radius: '6px', deco: 'radial-gradient(circle at 50% 42%, rgba(255,61,242,.55), rgba(255,61,242,.12) 38%, transparent 64%)' },
    swatch: ['#0a0420', '#ff3df2'],
    mark: ['#ff3df2', '#29f0ff'],
    fonts: {
      href: `${GF}Orbitron:wght@500..800&family=Inter:wght@400..700&display=swap`,
      families: ['700 1em Orbitron', '400 1em Inter', '600 1em Inter'],
    },
    particles: { ink: rgb('#7b2bff'), light: rgb('#fdf2ff'), hot: rgb('#29f0ff'), cold: rgb('#ff3df2'), glow: true },
  },
  {
    id: 'pcb',
    label: 'Circuit',
    base: 'dark',
    preview: { bg: '#0b3d24', fg: '#eafff1', accent: '#f2b544', onAccent: '#2a1a00', font: "'JetBrains Mono', monospace", radius: '4px', deco: 'linear-gradient(90deg, transparent 70%, rgba(201,141,46,.55) 70% 71.5%, transparent 71.5%), linear-gradient(transparent 55%, rgba(201,141,46,.55) 55% 57%, transparent 57%)' },
    swatch: ['#0b3d24', '#f2b544'],
    mark: ['#c98d2e', '#4dff88'],
    fonts: {
      href: `${GF}JetBrains+Mono:wght@400..700&family=Inter:wght@400..700&display=swap`,
      families: ['600 1em "JetBrains Mono"', '400 1em Inter'],
    },
    particles: { ink: rgb('#c98d2e'), light: rgb('#ffe9a8'), hot: rgb('#4dff88'), cold: rgb('#f2b544'), square: true },
  },
  {
    id: 'bauhaus',
    label: 'Bauhaus',
    base: 'classic',
    preview: { bg: '#f2ebdc', fg: '#111111', accent: '#e1251b', onAccent: '#ffffff', font: "'Archivo Black', sans-serif", radius: '0', deco: 'radial-gradient(circle at 92% 18%, #f7c21a 0 22%, transparent 22.5%), linear-gradient(135deg, transparent 72%, #1f4bd1 72%)', border: '2px solid #111' },
    swatch: ['#f2ebdc', '#e1251b'],
    mark: ['#e1251b', '#1f4bd1'],
    fonts: { href: `${GF}Archivo+Black&family=Inter:wght@400..800&display=swap`, families: ['400 1em "Archivo Black"', '400 1em Inter', '800 1em Inter'] },
    particles: { ink: rgb('#111111'), light: rgb('#1f4bd1'), hot: rgb('#1f4bd1'), cold: rgb('#e1251b'), square: true },
  },
];

const BY_ID = new Map(THEMES.map((item) => [item.id, item]));
export const themeInfo = (id: Theme): ThemeInfo => BY_ID.get(id) ?? THEMES[0];
export const baseOf = (id: Theme): BaseTheme => themeInfo(id).base;
const isTheme = (value: unknown): value is Theme => typeof value === 'string' && BY_ID.has(value as Theme);

const KEY = 'site.theme';

function stored(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    // Sumi became Anime: a visitor who chose it keeps the look in its place.
    const value = saved === 'sumi' ? 'anime' : saved;
    return isTheme(value) ? value : 'dark';
  } catch {
    return 'dark';
  }
}

const fromPage = typeof window === 'undefined' ? null : document.documentElement.dataset.skin || document.documentElement.dataset.theme;
let theme: Theme = typeof window === 'undefined' ? 'dark' : isTheme(fromPage) ? fromPage : stored();
let switching = false;
/** Scroll position to restore after a theme switch re-mounts the page. */
let keepScroll: number | null = null;
const listeners = new Set<() => void>();

// The boot script in index.html sets the look before the first paint. If the page
// says something else (a look that was renamed, or this module reloaded while a
// stale look was on), the page takes the chosen look now, so the styles and the
// code never disagree (a headline masked by one look and spaced by another clips).
if (typeof window !== 'undefined') {
  const root = document.documentElement;
  if (root.dataset.skin !== theme || root.dataset.theme !== baseOf(theme)) applyTheme(theme);
  else paintMark(...themeInfo(theme).mark);
}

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

/** Loads a theme's fonts (and its base look's) and resolves once they can be measured. */
export function ensureFonts(next: Theme): Promise<void> {
  const sets = [themeInfo(next).fonts, next !== baseOf(next) ? themeInfo(baseOf(next)).fonts : null].filter(Boolean) as NonNullable<
    ThemeInfo['fonts']
  >[];
  if (!sets.length) return Promise.resolve();
  const loads: Promise<unknown>[] = [];
  sets.forEach((fonts, index) => {
    const id = `fonts-${index ? baseOf(next) : next}`;
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = fonts.href;
      document.head.appendChild(link);
    }
    loads.push(...fonts.families.map((family) => document.fonts.load(family).catch(() => [])));
  });
  // Never hang the switch on a slow font server.
  return Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((resolve) => window.setTimeout(resolve, 2500))]);
}

/** Puts a look on the page: its base look and itself. */
export function applyTheme(next: Theme) {
  const root = document.documentElement;
  root.dataset.theme = baseOf(next);
  root.dataset.skin = next;
  paintMark(...themeInfo(next).mark);
}

export async function setTheme(next: Theme): Promise<void> {
  if (next === theme || switching) return;
  switching = true;
  await ensureFonts(next);
  keepScroll = window.scrollY;
  const root = document.documentElement;
  root.classList.add('theme-switching');
  window.setTimeout(() => {
    applyTheme(next);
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
