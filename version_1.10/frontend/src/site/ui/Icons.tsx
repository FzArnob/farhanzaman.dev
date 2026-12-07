import { useTheme, type Theme } from '../theme';

/** Line icons on a 24 grid, drawn with currentColor. */

const PATHS = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  'arrow-up-right': 'M7 17L17 7M8 7h9v9',
  'arrow-up': 'M12 19V5M6 11l6-6 6 6',
  'arrow-left': 'M19 12H5M11 18l-6-6 6-6',
  plus: 'M12 5v14M5 12h14',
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

/** The look switcher's icon: a moon, a serif "Aa", or a pixel invader. */
export function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === 'retro') {
    // 11×8 invader
    const rows = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'];
    return (
      <svg width="22" height="16" viewBox="0 0 11 8" shapeRendering="crispEdges" aria-hidden="true">
        {rows.flatMap((row, y) => [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null)))}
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

/** SyncBot as a pixel robot, for the retro look. */
function PixelBot({ size }: { size: number }) {
  const rows = ['0011111100', '0100000010', '1011001101', '1011001101', '1000000001', '1001111001', '0100000010', '0011111100', '0001001000', '0011001100'];
  const color = (y: number) => (y === 2 || y === 3 ? '#73EFF7' : y >= 8 ? '#FFCD75' : '#F4F4F4');
  return (
    <svg className="botmark botmark-pixel" width={size} height={size} viewBox="0 0 10 10" shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={color(y)} /> : null)))}
    </svg>
  );
}

/**
 * SyncBot's own mark: two arcs that orbit a core, one teal and one crimson,
 * turning against each other. `busy` speeds them up while it thinks.
 * In the retro look it becomes a pixel robot.
 */
export function BotMark({ size = 28, busy = false }: { size?: number; busy?: boolean }) {
  const theme = useTheme();
  if (theme === 'retro') return <PixelBot size={size} />;
  return (
    <svg className={`botmark${busy ? ' is-busy' : ''}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <radialGradient id="bm-core" cx="50%" cy="45%" r="55%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".45" stopColor="#7CF5E2" />
          <stop offset="1" stopColor="#00D3B4" />
        </radialGradient>
      </defs>
      <g className="botmark-a">
        <path d="M20 4a16 16 0 0115.2 11" fill="none" stroke="#00D3B4" strokeWidth="3" strokeLinecap="round" />
        <path d="M20 36A16 16 0 014.8 25" fill="none" stroke="#00D3B4" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      </g>
      <g className="botmark-b">
        <path d="M33 26a14 14 0 01-11 9.8" fill="none" stroke="#FD2155" strokeWidth="3" strokeLinecap="round" />
        <path d="M7 14a14 14 0 0111-9.8" fill="none" stroke="#FD2155" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      </g>
      <circle className="botmark-core" cx="20" cy="20" r="6.2" fill="url(#bm-core)" />
    </svg>
  );
}
