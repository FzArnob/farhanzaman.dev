/*
 * Themed cursors for fzarnob.com: small (20px), clean and simple, one set for
 * every look, coloured and styled to match it (see LOOKS below): a rounded or
 * crisp arrowhead, a pointing hand on links, a ring for loading, with a soft
 * lift, a flat offset or a glow, as the look itself does.
 *
 *   Retro is the exception: the same set in pixels, gold and cyan.
 *
 * build-css.cjs turns these into src/site/styles/cursors.css (npm run cursors).
 */
(function (root) {
  const SIZE = 20;
  const NAMES = [
    'default',
    'pointer',
    'text',
    'wait',
    'progress',
    'not-allowed',
    'help',
    'grab',
    'grabbing',
    'move',
    'zoom-in',
    'zoom-out',
    'crosshair',
    'ew-resize',
    'ns-resize',
    'nwse-resize',
    'nesw-resize',
  ];

  const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const rrect = (x, y, w, h, r) =>
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  const fill = (d, color, extra = '') => `<path d="${d}" fill="${color}"${extra}/>`;
  const line = (d, color, width, extra = '') =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const group = (transform, inner) => `<g transform="${transform}">${inner}</g>`;

  /* Hands, drawn on a 32-unit grid; shown at 0.625 to fit the 20px box. */
  const HAND = {
    point: [
      rrect(10.5, 3.5, 4.2, 13, 2.1),
      rrect(14.7, 10, 3.8, 7.5, 1.9),
      rrect(18.5, 11, 3.8, 7, 1.9),
      rrect(22.3, 12.6, 3.4, 6, 1.7),
      'M10.5 15H25.7V20.5C25.7 25 23 28 19 28H15.5C12.6 28 11.1 26.7 9.8 24.7L6.2 19.1C5.5 18 6 16.8 7.1 16.4C8.1 16.1 9 16.6 9.6 17.4L10.5 18.6Z',
    ],
    pointCrease: 'M14.7 14.8V17M18.5 15.2V17.2M22.3 15.9V17.6',
    open: [
      rrect(10.5, 7, 3.8, 12, 1.9),
      rrect(14.3, 5, 3.8, 14, 1.9),
      rrect(18.1, 6, 3.8, 13, 1.9),
      rrect(21.9, 9, 3.5, 10, 1.75),
      'M10.5 16H25.4V21.5C25.4 26 22.8 29 19 29H15.8C13 29 11.4 27.6 10.2 25.6L6.4 19.8C5.7 18.7 6.2 17.5 7.3 17.1C8.3 16.8 9.2 17.3 9.8 18.1L10.5 19.2Z',
    ],
    openCrease: 'M14.3 14.5V17.6M18.1 14.5V17.6M21.9 15V17.6',
    fist: [
      rrect(10.5, 12, 3.8, 7, 1.9),
      rrect(14.3, 11, 3.8, 8, 1.9),
      rrect(18.1, 11.5, 3.8, 7.5, 1.9),
      rrect(21.9, 12.5, 3.5, 6.5, 1.75),
      'M10.5 16H25.4V21C25.4 25 22.8 27.5 19 27.5H15.8C13 27.5 11.6 26.4 10.5 24.6L8.4 21C7.8 20 8.2 18.9 9.2 18.6C10 18.4 10.5 18.8 10.5 19.4Z',
    ],
    fistCrease: 'M14.3 14.8V17.6M18.1 14.8V17.6M21.9 15.2V17.6',
  };
  const hand = (parts, color, crease, creaseColor) =>
    group('scale(0.625)', parts.map((d) => fill(d, color)).join('') + line(crease, creaseColor, 1.2));

  /* ============================================================== VECTOR */

  /*
   * One clean set, drawn once and coloured and styled per look:
   *   fill     the arrow's colour, or [from, to] for a gradient
   *   accent   the small marks: the loading arc, the zoom sign, the "no" slash
   *   hand     the pointing / grabbing hand, and its crease colour
   *   corners  'round' (a softly rounded arrowhead, curved I-beam) or
   *            'sharp' (a crisp kite, straight I-beam), as the look's own corners
   *   shadow   'soft' (a gentle lift), 'hard' (a flat offset copy, as the look's
   *            buttons have) or 'glow'; in `shade`
   *   on       the colour cut into the zoom badge (the look's background)
 *   edge     an optional thin edge, only where the look itself draws them (Brutalist)
   */
  function vectorLook(p) {
    const gradient = Array.isArray(p.fill);
    const main = gradient ? 'url(#c)' : p.fill;
    const accent = p.accent;
    const sharp = p.corners === 'sharp';
    const filter =
      p.shadow === 'hard'
        ? `<filter id="s" x="-30%" y="-30%" width="170%" height="170%"><feDropShadow dx="${p.offset || 1.2}" dy="${p.offset || 1.2}" stdDeviation="0" flood-color="${p.shade}" flood-opacity="1"/></filter>`
        : p.shadow === 'glow'
          ? `<filter id="s" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0" stdDeviation="1.1" flood-color="${p.shade}" flood-opacity="0.9"/></filter>`
          : `<filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0.6" stdDeviation="0.8" flood-color="${p.shade}" flood-opacity="${p.shadeOpacity || 0.8}"/></filter>`;
    const defs =
      (gradient
        ? `<linearGradient id="c" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="18" y2="18"><stop offset="0" stop-color="${p.fill[0]}"/><stop offset="1" stop-color="${p.fill[1]}"/></linearGradient>`
        : '') + filter;
    const edge = p.edge ? ` stroke="${p.edge}" stroke-width="0.9" stroke-linejoin="round"` : '';

    // The arrowhead, tip at 0,0.
    const HEAD = sharp ? 'M0 0L13.6 5.4L7.9 7.9L5.4 13.6Z' : 'M0 0L13 5.1C13.7 5.4 13.7 6.3 13 6.6L8.1 8.2L6.6 13C6.3 13.7 5.4 13.7 5.1 13Z';
    const head = (x, y, scale) => group(`translate(${x} ${y}) scale(${scale})`, fill(HEAD, main, edge));
    const handArt = (parts, crease) =>
      group('scale(0.625)', parts.map((d) => fill(d, p.hand, p.edge ? ` stroke="${p.edge}" stroke-width="1.4" stroke-linejoin="round"` : '')).join('') + line(crease, p.handCrease, 1.2));
    const beam = sharp
      ? 'M7 3.4H13M7 16.6H13M10 3.4V16.6'
      : 'M7 3.2C8.6 3.2 10 3.7 10 5.3V14.7C10 16.3 8.6 16.8 7 16.8M13 3.2C11.4 3.2 10 3.7 10 5.3M10 14.7C10 16.3 11.4 16.8 13 16.8';
    const track = p.track || 'rgba(127,127,127,0.3)';
    const resize = line('M5.5 10H14.5', main, 1.6) + fill('M2.5 10L6.2 7V13Z', main) + fill('M17.5 10L13.8 13V7Z', main);
    // Zoom: a solid round badge in the look's colour with a clean plus (or minus) cut in it.
    const badge = (plus) =>
      fill(sharp ? rrect(2.2, 2.2, 15.6, 15.6, 3) : circle(10, 10, 7.8), main, edge) +
      line(plus ? 'M10 6.4V13.6M6.4 10H13.6' : 'M6.4 10H13.6', p.on, 1.8);
    // Move: four small chevrons round a dot.
    const chevrons =
      line('M7.6 4.4L10 2L12.4 4.4M7.6 15.6L10 18L12.4 15.6M4.4 7.6L2 10L4.4 12.4M15.6 7.6L18 10L15.6 12.4', main, 1.7) +
      fill(circle(10, 10, 2), accent);
    return {
      defs,
      shapes: {
        default: { hot: [2, 2], art: head(2, 2, 1) },
        pointer: { hot: [8, 2], art: handArt(HAND.point, HAND.pointCrease) },
        text: { hot: [10, 10], art: line(beam, main, 1.6) },
        wait: { hot: [10, 10], art: line(circle(10, 10, 6), track, 2.4) + line('M10 4A6 6 0 0 1 16 10', accent, 2.4) },
        progress: {
          hot: [2, 2],
          art: head(2, 2, 0.85) + line(circle(15.6, 15.6, 2.7), track, 1.7) + line('M15.6 12.9A2.7 2.7 0 0 1 18.3 15.6', accent, 1.7),
        },
        'not-allowed': { hot: [10, 10], art: line(circle(10, 10, 6), accent, 2) + line('M5.8 5.8L14.2 14.2', accent, 2) },
        help: {
          hot: [2, 2],
          art:
            head(2, 2, 0.85) +
            line('M13.7 13.2C13.7 12.1 14.5 11.5 15.5 11.5C16.5 11.5 17.3 12.1 17.3 13C17.3 14.2 15.5 14.3 15.5 15.6', accent, 1.5) +
            fill(circle(15.5, 17.6, 0.9), accent),
        },
        grab: { hot: [11, 10], art: handArt(HAND.open, HAND.openCrease) },
        grabbing: { hot: [11, 11], art: handArt(HAND.fist, HAND.fistCrease) },
        move: { hot: [10, 10], art: chevrons },
        'zoom-in': { hot: [10, 10], art: badge(true) },
        'zoom-out': { hot: [10, 10], art: badge(false) },
        crosshair: {
          hot: [10, 10],
          art: line('M10 2.5V7.5M10 12.5V17.5M2.5 10H7.5M12.5 10H17.5', main, 1.4) + fill(circle(10, 10, 1.3), accent),
        },
        'ew-resize': { hot: [10, 10], art: resize },
        'ns-resize': { hot: [10, 10], art: group('rotate(90 10 10)', resize) },
        'nwse-resize': { hot: [10, 10], art: group('rotate(45 10 10)', resize) },
        'nesw-resize': { hot: [10, 10], art: group('rotate(-45 10 10)', resize) },
      },
    };
  }

  /* Each look's colours and style (palettes from src/site/theme.ts). */
  const LOOKS = {
    // the signal gradient, a white hand, a soft lift off the dark
    dark: vectorLook({ on: '#07090d', fill: ['#7af7e3', '#00d3b4'], accent: '#fd2155', hand: '#f4f7fb', handCrease: 'rgba(7,9,13,0.45)', track: 'rgba(95,240,217,0.25)', corners: 'round', shadow: 'soft', shade: '#000' }),
    // ink on paper, oxblood marks
    classic: vectorLook({ on: '#f3eee4', fill: '#1b1916', accent: '#9b2335', hand: '#1b1916', handCrease: 'rgba(243,238,228,0.75)', track: 'rgba(27,25,22,0.2)', corners: 'round', shadow: 'soft', shade: '#1b1916', shadeOpacity: 0.3 }),
    // white lines and drafting yellow on blue
    blueprint: vectorLook({ on: '#0d3b8a', fill: '#ffffff', accent: '#ffd166', hand: '#eaf3ff', handCrease: 'rgba(13,59,138,0.55)', track: 'rgba(234,243,255,0.3)', corners: 'sharp', shadow: 'hard', shade: '#082a66', offset: 1 }),
    // hot pink to violet, cyan marks, glowing
    neon: vectorLook({ on: '#0a0420', fill: ['#ff7af6', '#ff3df2'], accent: '#29f0ff', hand: '#fdf2ff', handCrease: 'rgba(10,4,32,0.5)', track: 'rgba(255,61,242,0.3)', corners: 'round', shadow: 'glow', shade: '#ff3df2' }),
    // solder gold, signal green
    pcb: vectorLook({ on: '#0b3d24', fill: ['#ffd27a', '#f2b544'], accent: '#4dff88', hand: '#f2b544', handCrease: 'rgba(11,61,36,0.6)', track: 'rgba(242,181,68,0.3)', corners: 'round', shadow: 'soft', shade: '#031a0e' }),
    // primary red, black hand, a flat blue offset
    bauhaus: vectorLook({ on: '#ffffff', fill: '#e1251b', accent: '#1f4bd1', hand: '#111111', handCrease: 'rgba(242,235,220,0.8)', track: 'rgba(17,17,17,0.2)', corners: 'sharp', shadow: 'hard', shade: '#1f4bd1', offset: 1.3 }),
    // violet to teal, soft
    aurora: vectorLook({ on: '#ffffff', fill: ['#8b6dff', '#00b39a'], accent: '#6d4aff', hand: '#14161f', handCrease: 'rgba(245,246,251,0.75)', track: 'rgba(109,74,255,0.2)', corners: 'round', shadow: 'soft', shade: '#14161f', shadeOpacity: 0.3 }),
    // hot yellow with a hard red offset, like the look's buttons
    anime: vectorLook({ on: '#0e0b08', fill: '#ffcc1a', accent: '#ff3b30', hand: '#fff8ea', handCrease: 'rgba(14,11,8,0.5)', track: 'rgba(255,204,26,0.3)', corners: 'round', shadow: 'hard', shade: '#ff3b30', offset: 1.3 }),
    // black with a thin edge and an acid offset, square
    brutal: vectorLook({ on: '#e7ff3d', fill: '#000000', accent: '#ff4d00', hand: '#000000', handCrease: 'rgba(251,251,247,0.85)', track: 'rgba(0,0,0,0.2)', corners: 'sharp', shadow: 'hard', shade: '#c8e000', offset: 1.4 }),
  };

  /* =============================================================== RETRO */

  // Pixel art: each cell is 2px. c cyan, w white, g gold.
  const PX = { c: '#73eff7', w: '#f4f4f4', g: '#ffcd75' };
  const grid = (rows) => rows.map((r) => r.split(''));
  const fromFn = (w, h, fn) => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => fn(r, c) || '.'));
  const place = (base, top, r0, c0) => {
    const h = Math.max(base.length, r0 + top.length);
    const w = Math.max(base[0].length, c0 + top[0].length);
    const g = Array.from({ length: h }, () => Array(w).fill('.'));
    base.forEach((row, r) => row.forEach((v, c) => (g[r][c] = v)));
    top.forEach((row, r) => row.forEach((v, c) => v !== '.' && (g[r0 + r][c0 + c] = v)));
    return g;
  };
  const transpose = (g) => g[0].map((_, c) => g.map((row) => row[c]));
  const mirror = (g) => g.map((row) => row.slice().reverse());

  // The caret: a crisp pixel arrowhead, straight left edge, 45-degree front, no tail.
  const CARET = grid(['c......', 'cc.....', 'ccc....', 'cccc...', 'ccccc..', 'cccccc.', 'cccc...', 'cc.....']);
  const DOTS = grid(['gg.gg.gg', 'gg.gg.gg']);
  const SMALL_DOTS = grid(['g.g.g']);
  const QUESTION = grid(['.gg.', 'g..g', '...g', '..g.', '....', '..g.']);
  const RESIZE = grid(['..c...c..', '.cc...cc.', 'ccccccccc', '.cc...cc.', '..c...c..']);
  const DIAG = fromFn(9, 9, (r, c) => {
    if (r === c) return 'c';
    if ((r === 0 && c <= 3) || (c === 0 && r <= 3)) return 'c';
    if ((r === 8 && c >= 5) || (c === 8 && r >= 5)) return 'c';
  });

  const RETRO_PIXELS = {
    default: { hot: [1, 1], g: CARET },
    pointer: {
      hot: [7, 1],
      g: grid([
        '...ww......',
        '...ww......',
        '...ww......',
        '...ww.ww.ww',
        '...wwcwwcww',
        'ww.wwcwwcww',
        'wwwwwwwwwww',
        '.wwwwwwwwwc',
        '..wwwwwwwwc',
        '...wwwwwwc.',
        '....wwwwc..',
      ]),
    },
    text: { hot: [3, 9], g: grid(['ccc', '.c.', '.c.', '.c.', '.c.', '.c.', '.c.', '.c.', 'ccc']) },
    wait: { hot: [8, 2], g: DOTS },
    progress: { hot: [1, 1], g: place(CARET, SMALL_DOTS, 8, 5) },
    // a pixel "no" sign: a ring with its slash
    'not-allowed': {
      hot: [11, 11],
      g: fromFn(11, 11, (r, c) => {
        const d = Math.hypot(r - 5, c - 5);
        if ((d >= 4.3 && d <= 5.3) || (r === c && r >= 2 && r <= 8)) return 'g';
      }),
    },
    help: { hot: [1, 1], g: place(CARET, QUESTION, 3, 6) },
    // pixel hands: open to grab, closed while grabbing
    grab: {
      hot: [9, 9],
      g: grid(['..w.w.w..', '..w.w.w.w', '..w.w.w.w', 'w.wwwwwww', 'wwwwwwwww', '.wwwwwwww', '.wwwwwwww', '..wwwwww.', '...wwww..']),
    },
    grabbing: {
      hot: [10, 7],
      g: grid(['..wwwwwww.', '.wwcwcwcww', '.wwwwwwwww', 'wwwwwwwwww', '.wwwwwwwww', '..wwwwwww.', '...wwwww..']),
    },
    move: {
      hot: [9, 9],
      g: grid(['....c....', '...ccc...', '....c....', '.c..c..c.', 'ccccccccc', '.c..c..c.', '....c....', '...ccc...', '....c....']),
    },
    'zoom-in': { hot: [7, 7], g: grid(['..ccc..', '.ccccc.', 'cccwccc', 'ccwwwcc', 'cccwccc', '.ccccc.', '..ccc..']) },
    'zoom-out': { hot: [7, 7], g: grid(['..ccc..', '.ccccc.', 'ccccccc', 'ccwwwcc', 'ccccccc', '.ccccc.', '..ccc..']) },
    crosshair: {
      hot: [9, 9],
      g: fromFn(9, 9, (r, c) => {
        if (r === 4 && c === 4) return 'g';
        if (c === 4 && (r <= 2 || r >= 6)) return 'c';
        if (r === 4 && (c <= 2 || c >= 6)) return 'c';
      }),
    },
    'ew-resize': { hot: [9, 5], g: RESIZE },
    'ns-resize': { hot: [5, 9], g: transpose(RESIZE) },
    'nwse-resize': { hot: [9, 9], g: DIAG },
    'nesw-resize': { hot: [9, 9], g: mirror(DIAG) },
  };

  function pixelArt(g) {
    const runs = (color, dx) => {
      const out = [];
      g.forEach((row, r) => {
        let c = 0;
        while (c < row.length) {
          const v = row[c];
          let e = c;
          while (e + 1 < row.length && row[e + 1] === v) e++;
          if (v !== '.') out.push(`<path d="M${c + dx} ${r + dx}h${e - c + 1}v1h${-(e - c + 1)}z" fill="${color || PX[v]}"/>`);
          c = e + 1;
        }
      });
      return out.join('');
    };
    // A hard shadow, half a cell down and right, then the pixels.
    return `<g opacity="0.75">${runs('#12131f', 0.5)}</g>${runs(null, 0)}`;
  }

  /* ============================================================== render */

  function svg(theme, name) {
    if (theme === 'retro') {
      const { g } = RETRO_PIXELS[name];
      const w = g[0].length + 1;
      const h = g.length + 1;
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${pixelArt(g)}</svg>`,
        w: w * 2,
        h: h * 2,
      };
    }
    const look = LOOKS[theme] || LOOKS.dark;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${look.defs}</defs><g filter="url(#s)">${look.shapes[name].art}</g></svg>`,
      w: SIZE,
      h: SIZE,
    };
  }

  function hotspot(theme, name) {
    if (theme === 'retro') return RETRO_PIXELS[name].hot;
    return (LOOKS[theme] || LOOKS.dark).shapes[name].hot;
  }

  function dataUri(markup) {
    return (
      'data:image/svg+xml,' +
      markup.replace(/"/g, "'").replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\s+/g, ' ')
    );
  }

  // The full value for a CSS cursor property, the standard keyword as fallback.
  function css(theme, name) {
    const [x, y] = hotspot(theme, name);
    return `url("${dataUri(svg(theme, name).svg)}") ${x} ${y}, ${name}`;
  }

  const api = { NAMES, LOOK_NAMES: ['dark', 'classic', 'retro', ...Object.keys(LOOKS).filter((k) => k !== 'dark' && k !== 'classic')], svg, hotspot, dataUri, css };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FZ_CURSORS = api;
})(typeof window !== 'undefined' ? window : globalThis);
