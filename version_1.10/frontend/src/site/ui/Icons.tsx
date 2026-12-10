import type { Theme } from '../theme';

/** Line icons on a 24 grid, drawn with currentColor. */

const PATHS = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  'arrow-up-right': 'M7 17L17 7M8 7h9v9',
  'arrow-up': 'M12 19V5M6 11l6-6 6 6',
  'arrow-left': 'M19 12H5M11 18l-6-6 6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  expand: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  collapse: 'M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7',
  stop: 'M7 7h10v10H7z',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  menu: 'M4 7h16M4 12h16M4 17h10',
  chat: 'M4 5h16v11H9l-5 4V5z',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  sidebar: 'M4 5h16v14H4zM9 5v14',
  chevron: 'M6 9l6 6 6-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  github:
    'M12 3a9 9 0 00-2.8 17.6c.5.1.6-.2.6-.4v-1.6c-2.5.5-3-1.1-3-1.1-.4-1-1-1.3-1-1.3-.8-.6.1-.6.1-.6.9.1 1.4 1 1.4 1 .8 1.4 2.1 1 2.6.8.1-.6.3-1 .6-1.2-2-.2-4.1-1-4.1-4.4 0-1 .4-1.8.9-2.4-.1-.2-.4-1.1.1-2.4 0 0 .8-.2 2.5.9a8.6 8.6 0 014.5 0c1.7-1.1 2.5-.9 2.5-.9.5 1.3.2 2.2.1 2.4.6.6.9 1.4.9 2.4 0 3.4-2.1 4.2-4.1 4.4.3.3.6.8.6 1.6v2.4c0 .2.1.5.6.4A9 9 0 0012 3z',
  linkedin: 'M5 9h3v10H5zM6.5 4.5a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zM10.5 9h3v1.5c.5-.9 1.6-1.7 3.2-1.7 3 0 3.3 2 3.3 4.4V19h-3v-5.2c0-1.3 0-2.6-1.6-2.6s-1.9 1.2-1.9 2.5V19h-3z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z',
  play: 'M8 5l11 7-11 7z',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: IconName[] = ['github', 'linkedin', 'play', 'stop', 'sparkle'];

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  const filled = FILLED.includes(name);
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The FZ mark, in its two colours. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="16 0 78 100" aria-hidden="true">
      <polygon fill="#FD2155" points="35.809,5.92 35.842,10.792 73.078,10.498 65.111,20.013 20.598,19.741 20.428,43.179 24.88,43.191 25.22,25.007 67.496,25.007 86.697,5.773" />
      <polygon fill="#FD2155" points="40.702,32.104 35.842,32.104 35.538,43.812 54.297,44.083 45.754,53.237 20.032,53.003 20.032,97.548 40.645,77.998 40.633,65.148 36.224,65.198 36.224,76.712 24.241,86.812 24.428,58.281 46.276,58.659 67.496,38.839 40.579,38.683" />
      <polygon fill="#00D3B4" points="39.663,4.146 39.697,9.018 76.933,8.724 68.965,18.239 24.452,17.968 24.282,41.406 28.734,41.417 29.074,23.234 71.35,23.234 90.551,4" />
      <polygon fill="#00D3B4" points="44.556,30.331 39.697,30.331 39.392,42.039 58.151,42.31 49.608,51.464 23.886,51.23 23.886,95.774 44.5,76.224 44.488,63.375 40.078,63.426 40.078,74.938 28.095,85.038 28.282,56.508 50.132,56.886 71.35,37.066 44.434,36.91" />
    </svg>
  );
}

/** The new looks' icons: line drawings in the current colour. */
const SKIN_ICONS: Partial<Record<Theme, JSX.Element>> = {
  // a drafting grid
  blueprint: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" />
      <path d="M9 3.5v17M15 3.5v17M3.5 9h17M3.5 15h17" strokeWidth={1} />
    </>
  ),
  // a neon sun over the horizon
  neon: (
    <>
      <path d="M5.5 13a6.5 6.5 0 0113 0z" />
      <path d="M3 16h18M5 19h14" />
    </>
  ),
  // a chip with its pins
  pcb: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="1" />
      <path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5" />
    </>
  ),
  // a circle and a triangle
  bauhaus: (
    <>
      <circle cx="8.5" cy="8.5" r="4.5" />
      <path d="M14 20.5l4-7 4 7z" transform="translate(-2 -1)" />
    </>
  ),
  // two bands of light
  aurora: <path d="M3 10c3-4 6 2 9-1s6-5 9-2M3 16c3-4 6 2 9-1s6-5 9-2" />,
  // an ensō, the brush circle
  sumi: <path d="M18.5 8.5A7.5 7.5 0 1 0 16 18.2" strokeWidth={2.4} />,
  // a square with a hard shadow
  brutal: (
    <>
      <rect x="6" y="6" width="13" height="13" fill="currentColor" stroke="none" />
      <rect x="3.5" y="3.5" width="13" height="13" fill="var(--night)" />
    </>
  ),
};

/** The look switcher's icon: a moon, a serif "Aa", a console prompt, or the new looks' own. */
export function ThemeIcon({ theme }: { theme: Theme }) {
  const skin = SKIN_ICONS[theme];
  if (skin) {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {skin}
      </svg>
    );
  }
  if (theme === 'retro') {
    // A console prompt: >_
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" aria-hidden="true">
        <rect x="2.5" y="4.5" width="19" height="15" strokeWidth={1.6} />
        <path d="M7 9.5l3 2.5-3 2.5M12 15h5" />
      </svg>
    );
  }
  if (theme === 'classic') {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <text x="12" y="17.5" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="15" fontStyle="italic" fill="currentColor">
          Aa
        </text>
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
      <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
    </svg>
  );
}

/**
 * SyncBot: a little robot, built in CSS (styles/agent.css, .bot) from its
 * picture's own proportions. Antenna, a rimmed head whose screen has a strip
 * down its left and along its bottom, two eyes, a body on two legs, and two
 * arms in the look's accent; the right one waves. `size` is its height.
 * `busy`: its eyes glance about while it thinks. `waving`: it waves twice.
 * `act`: one of its idle gestures (BOT_ACTS), played once; the head and the
 * body are grouped so a gesture can nod the one or lower the other. `gaze`:
 * which way to look during "notice" (towards the visitor's pointer), -1..1.
 */
export function BotMark({
  size = 28,
  busy = false,
  waving = false,
  act,
  gaze,
}: {
  size?: number;
  busy?: boolean;
  waving?: boolean;
  act?: BotAct | null;
  gaze?: { x: number; y: number };
}) {
  const style: Record<string, string> = { fontSize: `${size / 19.5}px` };
  if (gaze) {
    style['--gx'] = gaze.x.toFixed(3);
    style['--gy'] = gaze.y.toFixed(3);
  }
  return (
    <span
      className={`bot${busy ? ' is-busy' : ''}${waving ? ' is-waving' : ''}${act ? ` act-${act}` : ''}`}
      style={style}
      aria-hidden="true"
    >
      <span className="bot-upper">
        <i className="bot-antenna" />
        <i className="bot-head" />
        <i className="bot-eye l" />
        <i className="bot-eye r" />
      </span>
      <span className="bot-mid">
        <i className="bot-arm l" />
        <i className="bot-arm r" />
        <i className="bot-torso" />
      </span>
      <i className="bot-leg l" />
      <i className="bot-leg r" />
      {act && BOT_FX[act] && <span className={`bot-fx bot-fx-${act}`}>{BOT_FX[act]}</span>}
    </span>
  );
}

/** The little marks some gestures make: z's, radio rings, ? and !, notes. */
const BOT_FX: Partial<Record<BotAct, JSX.Element>> = {
  sleep: (
    <>
      <b>z</b>
      <b>z</b>
      <b>Z</b>
    </>
  ),
  signal: (
    <>
      <b />
      <b />
      <b />
    </>
  ),
  think: (
    <>
      <b>?</b>
      <b>!</b>
    </>
  ),
  groove: (
    <>
      <b>♪</b>
      <b>♫</b>
      <b>♪</b>
    </>
  ),
  notice: <b>!</b>,
};

/**
 * SyncBot's idle gestures on its button, with how long each one runs (ms).
 * The button stays put; only the little robot moves.
 */
export const BOT_ACTS = {
  wave: 2800, // a hop, then leans in, antenna wiggling, and waves twice
  hop: 2000, // hops left, hops right, then a flip back home
  stroll: 6400, // walks out of its circle, waves back at it, runs back and jumps in
  sleep: 6800, // slouches and nods off (z z Z), starts awake, shakes its head
  sit: 6000, // sits, looks at the ground, then up at you with two nods, and stands
  spin: 2000, // a double twirl in the air, arms out, landing in a pose
  look: 4600, // leans and peers left, then right, up on tiptoe, then nods
  dance: 4400, // sways and pumps its arms, moonwalks away and back, strikes a pose
  signal: 3800, // the antenna picks something up, it shivers, then nods: got it
  stretch: 4000, // arms up on tiptoe, a long yawn, a twist each way, a shake out
  think: 4600, // paces tapping its head (?), has an idea (!), hurries back
  perch: 6000, // jumps up and sits on top of its button, legs swinging, nods, hops back
  orbit: 4600, // leaps out and runs a lap round its button, then drops back in
  groove: 4400, // music notes; it nods to the beat, bouncing and tapping a foot
  notice: 3600, // spots your pointer, turns to it, waves and nods
  peek: 5000, // ducks down into its button, peeks out, looks about, pops up
} as const;
export type BotAct = keyof typeof BOT_ACTS;
