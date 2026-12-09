/*
 * Themed cursors for fzarnob.com: small (20px), no outline, a soft or hard
 * shadow to lift them off the page, and a different idea for each look.
 *
 *   Dark     A neon arrowhead in the signal gradient. Links: a white
 *            pointing hand (white hands for grab, too).
 *   Classic  A fountain-pen nib in ink with an oxblood collar. Links: a
 *            manicule (the pointing hand from old books) with an oxblood cuff.
 *   Retro    A terminal caret in pixels. Links: a pixel pointing hand.
 *            [+] and [-] to zoom, dots for loading, gold instead of red.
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

  /* ================================================================ DARK */

  const DARK = (() => {
    const cyan = 'url(#c)';
    const signal = 'url(#cr)';
    const red = '#fd2155';
    // Hands are white, with soft creases.
    const white = '#f4f7fb';
    const crease = 'rgba(7, 9, 13, 0.45)';
    const defs =
      '<linearGradient id="c" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="18" y2="18"><stop offset="0" stop-color="#7af7e3"/><stop offset="1" stop-color="#00d3b4"/></linearGradient>' +
      '<linearGradient id="cr" gradientUnits="userSpaceOnUse" x1="4" y1="4" x2="18" y2="18"><stop offset="0" stop-color="#00d3b4"/><stop offset="1" stop-color="#fd2155"/></linearGradient>' +
      '<filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0.6" stdDeviation="0.8" flood-color="#000" flood-opacity="0.8"/></filter>';
    // A rounded arrowhead, tip at 0,0, symmetric about the diagonal.
    const HEAD = 'M0 0L13 5.1C13.7 5.4 13.7 6.3 13 6.6L8.1 8.2L6.6 13C6.3 13.7 5.4 13.7 5.1 13Z';
    const head = (x, y, scale, color) => group(`translate(${x} ${y}) scale(${scale})`, fill(HEAD, color));
    const resize = line('M5.5 10H14.5', cyan, 1.6) + fill('M2.5 10L6.2 7V13Z', cyan) + fill('M17.5 10L13.8 13V7Z', cyan);
    const lens = (plus) =>
      line(circle(8.5, 8.5, 4.6), cyan, 1.8) +
      line('M12 12L16.6 16.6', cyan, 2.4) +
      line(plus ? 'M8.5 6.5V10.5M6.5 8.5H10.5' : 'M6.5 8.5H10.5', red, 1.6);
    return {
      defs,
      shapes: {
        default: { hot: [2, 2], art: head(2, 2, 1, cyan) },
        pointer: { hot: [8, 2], art: hand(HAND.point, white, HAND.pointCrease, crease) },
        text: {
          hot: [10, 10],
          art: line(
            'M7 3.2C8.6 3.2 10 3.7 10 5.3V14.7C10 16.3 8.6 16.8 7 16.8M13 3.2C11.4 3.2 10 3.7 10 5.3M10 14.7C10 16.3 11.4 16.8 13 16.8',
            cyan,
            1.6
          ),
        },
        wait: {
          hot: [10, 10],
          art: line(circle(10, 10, 6), 'rgba(95,240,217,0.25)', 2.4) + line('M10 4A6 6 0 0 1 16 10', signal, 2.4),
        },
        progress: {
          hot: [2, 2],
          art: head(2, 2, 0.85, cyan) + line(circle(15.6, 15.6, 2.7), 'rgba(95,240,217,0.3)', 1.7) + line('M15.6 12.9A2.7 2.7 0 0 1 18.3 15.6', red, 1.7),
        },
        'not-allowed': { hot: [10, 10], art: line(circle(10, 10, 6), red, 2) + line('M5.8 5.8L14.2 14.2', red, 2) },
        help: {
          hot: [2, 2],
          art:
            head(2, 2, 0.85, cyan) +
            line('M13.7 13.2C13.7 12.1 14.5 11.5 15.5 11.5C16.5 11.5 17.3 12.1 17.3 13C17.3 14.2 15.5 14.3 15.5 15.6', red, 1.5) +
            fill(circle(15.5, 17.6, 0.9), red),
        },
        grab: { hot: [11, 10], art: hand(HAND.open, white, HAND.openCrease, crease) },
        grabbing: { hot: [11, 11], art: hand(HAND.fist, white, HAND.fistCrease, crease) },
        move: {
          hot: [10, 10],
          art:
            line('M10 4.8V15.2M4.8 10H15.2', cyan, 1.6) +
            fill('M10 1.8L12.8 5.2H7.2Z', cyan) +
            fill('M10 18.2L7.2 14.8H12.8Z', cyan) +
            fill('M1.8 10L5.2 7.2V12.8Z', cyan) +
            fill('M18.2 10L14.8 12.8V7.2Z', cyan),
        },
        'zoom-in': { hot: [8, 8], art: lens(true) },
        'zoom-out': { hot: [8, 8], art: lens(false) },
        crosshair: {
          hot: [10, 10],
          art: line('M10 2.5V7.5M10 12.5V17.5M2.5 10H7.5M12.5 10H17.5', cyan, 1.4) + fill(circle(10, 10, 1.3), red),
        },
        'ew-resize': { hot: [10, 10], art: resize },
        'ns-resize': { hot: [10, 10], art: group('rotate(90 10 10)', resize) },
        'nwse-resize': { hot: [10, 10], art: group('rotate(45 10 10)', resize) },
        'nesw-resize': { hot: [10, 10], art: group('rotate(-45 10 10)', resize) },
      },
    };
  })();

  /* ============================================================= CLASSIC */

  const CLASSIC = (() => {
    const ink = '#1b1916';
    const paper = '#f3eee4';
    const ox = '#9b2335';
    const defs =
      '<filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0.4" dy="0.7" stdDeviation="0.6" flood-color="#1b1916" flood-opacity="0.35"/></filter>';
    // A fountain-pen nib, tip at 0,0, the pen running down +y; turned to point up and left.
    const NIB =
      fill('M0 0C0.9 2.6 3.4 5.6 3.9 8.6L4.1 10.4H-4.1L-3.9 8.6C-3.4 5.6-0.9 2.6 0 0Z', ink) +
      fill('M-4.4 10.4H4.4V12.6H-4.4Z', ox) +
      fill('M-3.6 12.6H3.6V14.4H-3.6Z', ink) +
      line('M0 1.8V6.3', paper, 0.7) +
      fill(circle(0, 7.2, 0.95), paper);
    const nib = (x, y, scale) => group(`translate(${x} ${y}) rotate(-45) scale(${scale})`, NIB);
    // Swallow-tail arrowheads, as on an engraved diagram.
    const resize =
      line('M5 10H15', ink, 1.3) + fill('M2.2 10L6.2 7.2L5.2 10L6.2 12.8Z', ink) + fill('M17.8 10L13.8 12.8L14.8 10L13.8 7.2Z', ink);
    const lens = (plus) =>
      line(circle(8.5, 8.5, 4.6), ink, 1.6) +
      line('M12 12L16.8 16.8', ink, 2.6) +
      line(plus ? 'M8.5 6.6V10.4M6.6 8.5H10.4' : 'M6.6 8.5H10.4', ox, 1.4);
    const HOURGLASS =
      line('M5 2.6H15M5 17.4H15', ink, 1.6) +
      line('M6.3 3.3C6.3 7 9 8.6 9 10C9 11.4 6.3 13 6.3 16.7M13.7 3.3C13.7 7 11 8.6 11 10C11 11.4 13.7 13 13.7 16.7', ink, 1.1) +
      fill('M7.5 5.5H12.5C12.1 7.3 10.6 8.4 10 9C9.4 8.4 7.9 7.3 7.5 5.5Z', ox) +
      fill('M7.1 16.2C7.7 14.4 9 13.6 10 13.4C11 13.6 12.3 14.4 12.9 16.2Z', ox);
    return {
      defs,
      shapes: {
        default: { hot: [2, 2], art: nib(2, 2, 1.15) },
        pointer: {
          hot: [8, 2],
          art:
            hand(HAND.point, ink, HAND.pointCrease, paper) +
            // The manicule's cuff.
            group('scale(0.625)', fill('M12.3 25.4H24.6V29.6H12.3Z', ox) + line('M13.4 27.5H23.5', paper, 0.9, ' stroke-dasharray="1.4 1.2"')),
        },
        text: {
          hot: [10, 10],
          art: line(
            'M7.2 3.4C8.8 3.4 10 4 10 5.4V14.6C10 16 8.8 16.6 7.2 16.6M12.8 3.4C11.2 3.4 10 4 10 5.4M10 14.6C10 16 11.2 16.6 12.8 16.6',
            ink,
            1.3
          ),
        },
        wait: { hot: [10, 10], art: HOURGLASS },
        progress: { hot: [2, 2], art: nib(2, 2, 0.95) + group('translate(11.2 10.8) scale(0.44)', HOURGLASS) },
        'not-allowed': { hot: [10, 10], art: line(circle(10, 10, 6), ox, 1.8) + line('M5.8 5.8L14.2 14.2', ox, 1.8) },
        help: {
          hot: [2, 2],
          art:
            nib(2, 2, 0.95) +
            line('M13.9 13C14 11.9 14.9 11.3 15.8 11.3C16.8 11.3 17.4 12 17.3 12.9C17.1 14.2 15.4 14.3 15.3 15.7', ox, 1.4) +
            fill(circle(15.2, 17.6, 0.85), ox),
        },
        grab: { hot: [11, 10], art: hand(HAND.open, ink, HAND.openCrease, paper) },
        grabbing: { hot: [11, 11], art: hand(HAND.fist, ink, HAND.fistCrease, paper) },
        move: {
          hot: [10, 10],
          art:
            line('M10 4.6V15.4M4.6 10H15.4', ink, 1.3) +
            fill('M10 1.8L12.8 5.8L10 4.8L7.2 5.8Z', ink) +
            fill('M10 18.2L7.2 14.2L10 15.2L12.8 14.2Z', ink) +
            fill('M1.8 10L5.8 7.2L4.8 10L5.8 12.8Z', ink) +
            fill('M18.2 10L14.2 12.8L15.2 10L14.2 7.2Z', ink),
        },
        'zoom-in': { hot: [8, 8], art: lens(true) },
        'zoom-out': { hot: [8, 8], art: lens(false) },
        crosshair: {
          hot: [10, 10],
          art: line('M10 2.5V7.6M10 12.4V17.5M2.5 10H7.6M12.4 10H17.5', ink, 1.1) + fill(circle(10, 10, 1.2), ox),
        },
        'ew-resize': { hot: [10, 10], art: resize },
        'ns-resize': { hot: [10, 10], art: group('rotate(90 10 10)', resize) },
        'nwse-resize': { hot: [10, 10], art: group('rotate(45 10 10)', resize) },
        'nesw-resize': { hot: [10, 10], art: group('rotate(-45 10 10)', resize) },
      },
    };
  })();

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
    'not-allowed': {
      hot: [7, 7],
      g: fromFn(7, 7, (r, c) => (r === c || r + c === 6 ? 'g' : '')),
    },
    help: { hot: [1, 1], g: place(CARET, QUESTION, 3, 6) },
    grab: { hot: [5, 8], g: grid(['cc.cc', 'cc.cc', '.....', 'cc.cc', 'cc.cc', '.....', 'cc.cc', 'cc.cc']) },
    grabbing: { hot: [5, 6], g: grid(['gg.gg', 'gg.gg', 'gg.gg', 'gg.gg', 'gg.gg', 'gg.gg']) },
    move: {
      hot: [9, 9],
      g: grid(['....c....', '...ccc...', '....c....', '.c..c..c.', 'ccccccccc', '.c..c..c.', '....c....', '...ccc...', '....c....']),
    },
    'zoom-in': { hot: [7, 5], g: grid(['cc...cc', 'c..g..c', 'c.ggg.c', 'c..g..c', 'cc...cc']) },
    'zoom-out': { hot: [7, 5], g: grid(['cc...cc', 'c.....c', 'c.ggg.c', 'c.....c', 'cc...cc']) },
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
    const look = theme === 'classic' ? CLASSIC : DARK;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${look.defs}</defs><g filter="url(#s)">${look.shapes[name].art}</g></svg>`,
      w: SIZE,
      h: SIZE,
    };
  }

  function hotspot(theme, name) {
    if (theme === 'retro') return RETRO_PIXELS[name].hot;
    return (theme === 'classic' ? CLASSIC : DARK).shapes[name].hot;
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

  const api = { NAMES, svg, hotspot, dataUri, css };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FZ_CURSORS = api;
})(typeof window !== 'undefined' ? window : globalThis);
