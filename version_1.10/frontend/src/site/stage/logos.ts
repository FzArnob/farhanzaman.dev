/**
 * Every project's logo as a particle cloud. Projects with a real logo use the
 * image (its plain background is cut away); the rest get a mark drawn here in
 * the project's own colours. A logo is drawn on a small canvas and sampled:
 * edges a little denser than fills, so the shape reads crisply.
 */

import type { Cloud } from './shapes';

type Draw = (ctx: CanvasRenderingContext2D) => void;
interface LogoSpec {
  /** The project's main colour: used where a logo's own ink is too dark to see. */
  color: string;
  image?: string;
  draw?: Draw;
}

const S = 240; // canvas size; the mark is drawn inside a 200px box at the centre
const C = S / 2;

/* ---------------------------------------------------------------- helpers */

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const line = (ctx: CanvasRenderingContext2D, pts: [number, number][], close = false) => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
};
const pen = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
};
const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

/* ------------------------------------------------------------------ marks */

const LOGOS: Record<string, LogoSpec> = {
  '3d-explainer-studio': {
    color: '#ff8a3d',
    draw: (ctx) => {
      // an isometric cube with a play button on its front face
      const top: [number, number][] = [[C, 30], [C + 82, 72], [C, 114], [C - 82, 72]];
      ctx.fillStyle = '#ffb27a';
      line(ctx, top, true);
      ctx.fill();
      ctx.fillStyle = '#ff8a3d';
      line(ctx, [[C - 82, 72], [C, 114], [C, 210], [C - 82, 168]], true);
      ctx.fill();
      ctx.fillStyle = '#c75a1c';
      line(ctx, [[C, 114], [C + 82, 72], [C + 82, 168], [C, 210]], true);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      line(ctx, [[C - 56, 120], [C - 56, 172], [C - 18, 150]], true);
      ctx.fill();
    },
  },
  'golpo-studio': {
    color: '#f2b134',
    draw: (ctx) => {
      // an open storybook
      pen(ctx, '#f2b134', 12);
      ctx.beginPath();
      ctx.moveTo(C, 70);
      ctx.quadraticCurveTo(C - 50, 46, C - 98, 62);
      ctx.lineTo(C - 98, 186);
      ctx.quadraticCurveTo(C - 50, 170, C, 194);
      ctx.quadraticCurveTo(C + 50, 170, C + 98, 186);
      ctx.lineTo(C + 98, 62);
      ctx.quadraticCurveTo(C + 50, 46, C, 70);
      ctx.lineTo(C, 194);
      ctx.stroke();
      pen(ctx, '#e85d75', 7);
      [96, 120, 144].forEach((y) => {
        line(ctx, [[C - 76, y], [C - 24, y + 4]]);
        ctx.stroke();
      });
      dot(ctx, C + 50, 112, 18, '#e85d75');
    },
  },
  'ai-ink-studio': {
    color: '#ffc800',
    draw: (ctx) => {
      // a pen nib, its slit and breather hole
      ctx.fillStyle = '#ffc800';
      ctx.beginPath();
      ctx.moveTo(C, 214);
      ctx.bezierCurveTo(C - 30, 160, C - 70, 120, C - 58, 58);
      ctx.lineTo(C - 30, 26);
      ctx.lineTo(C + 30, 26);
      ctx.lineTo(C + 58, 58);
      ctx.bezierCurveTo(C + 70, 120, C + 30, 160, C, 214);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      dot(ctx, C, 104, 13, '#000');
      pen(ctx, '#000', 6);
      line(ctx, [[C, 116], [C, 204]]);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  syncbot: {
    color: '#00d3b4',
    draw: (ctx) => {
      pen(ctx, '#00d3b4', 18);
      ctx.beginPath();
      ctx.arc(C, C, 86, -Math.PI / 2, 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(C, C, 86, Math.PI / 2, Math.PI + 0.15);
      ctx.stroke();
      pen(ctx, '#fd2155', 18);
      ctx.beginPath();
      ctx.arc(C, C, 58, 0.4, Math.PI / 2 + 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(C, C, 58, Math.PI + 0.4, Math.PI * 1.5 + 0.6);
      ctx.stroke();
      dot(ctx, C, C, 26, '#7cf5e2');
    },
  },
  adit: {
    color: '#ff4655',
    draw: (ctx) => {
      // a crosshair with a hit marker
      pen(ctx, '#ff4655', 12);
      ctx.beginPath();
      ctx.arc(C, C, 74, 0, Math.PI * 2);
      ctx.stroke();
      [[C, 22, C, 72], [C, 168, C, 218], [22, C, 72, C], [168, C, 218, C]].forEach(([a, b, c, d]) => {
        line(ctx, [[a, b], [c, d]]);
        ctx.stroke();
      });
      dot(ctx, C, C, 12, '#ffffff');
    },
  },
  'silicon-agent': {
    color: '#7aa2f7',
    draw: (ctx) => {
      // a hexagon around an S
      pen(ctx, '#7aa2f7', 12);
      const hex: [number, number][] = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        return [C + Math.cos(a) * 92, C + Math.sin(a) * 92];
      });
      line(ctx, hex, true);
      ctx.stroke();
      ctx.fillStyle = '#c0caf5';
      ctx.font = '700 118px Geist, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('S', C, C + 6);
    },
  },
  cutetube: {
    color: '#ff5c8a',
    draw: (ctx) => {
      ctx.fillStyle = '#ff5c8a';
      rr(ctx, 26, 58, 188, 128, 36);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      line(ctx, [[C - 24, 92], [C - 24, 152], [C + 30, 122]], true);
      ctx.fill();
    },
  },
  cutemute: {
    color: '#2f7ce8',
    draw: (ctx) => {
      // a microphone, struck through
      ctx.fillStyle = '#2f7ce8';
      rr(ctx, C - 30, 26, 60, 110, 30);
      ctx.fill();
      pen(ctx, '#2f7ce8', 12);
      ctx.beginPath();
      ctx.arc(C, 112, 56, 0.1, Math.PI - 0.1);
      ctx.stroke();
      line(ctx, [[C, 168], [C, 206]]);
      ctx.stroke();
      line(ctx, [[C - 34, 210], [C + 34, 210]]);
      ctx.stroke();
      pen(ctx, '#8fb8ff', 14);
      line(ctx, [[40, 40], [200, 200]]);
      ctx.stroke();
    },
  },
  tally: {
    color: '#22c55e',
    draw: (ctx) => {
      pen(ctx, '#22c55e', 15);
      [64, 98, 132, 166].forEach((x) => {
        line(ctx, [[x, 48], [x, 192]]);
        ctx.stroke();
      });
      pen(ctx, '#bbf7d0', 15);
      line(ctx, [[40, 170], [196, 70]]);
      ctx.stroke();
    },
  },
  'ir-meeting-assistant': {
    color: '#6c7bff',
    draw: (ctx) => {
      // a microphone and the questions sorted into rising bars
      ctx.fillStyle = '#6c7bff';
      rr(ctx, 44, 40, 48, 92, 24);
      ctx.fill();
      pen(ctx, '#6c7bff', 10);
      ctx.beginPath();
      ctx.arc(68, 112, 42, 0.15, Math.PI - 0.15);
      ctx.stroke();
      line(ctx, [[68, 156], [68, 196]]);
      ctx.stroke();
      ctx.fillStyle = '#f6c453';
      [[124, 150, 54], [156, 116, 88], [188, 76, 128]].forEach(([x, y, h]) => {
        rr(ctx, x, y, 24, h, 6);
        ctx.fill();
      });
    },
  },
  'data-integration-platform': {
    color: '#3b82f6',
    draw: (ctx) => {
      // a shield guarding three linked nodes
      pen(ctx, '#3b82f6', 12);
      ctx.beginPath();
      ctx.moveTo(C, 22);
      ctx.lineTo(C + 86, 52);
      ctx.bezierCurveTo(C + 86, 140, C + 40, 190, C, 216);
      ctx.bezierCurveTo(C - 40, 190, C - 86, 140, C - 86, 52);
      ctx.closePath();
      ctx.stroke();
      const nodes: [number, number][] = [[C, 84], [C - 38, 150], [C + 38, 150]];
      pen(ctx, '#7dd3fc', 8);
      line(ctx, [...nodes, nodes[0]]);
      ctx.stroke();
      nodes.forEach(([x, y]) => dot(ctx, x, y, 15, '#7dd3fc'));
    },
  },
  'patent-cost-system': {
    color: '#9f7aea',
    draw: (ctx) => {
      // a document with a folded corner and a yen seal
      pen(ctx, '#9f7aea', 11);
      line(ctx, [[48, 26], [140, 26], [180, 66], [180, 214], [48, 214]], true);
      ctx.stroke();
      line(ctx, [[140, 26], [140, 66], [180, 66]]);
      ctx.stroke();
      pen(ctx, '#c4b5fd', 8);
      [92, 118, 144].forEach((y) => {
        line(ctx, [[72, y], [126, y]]);
        ctx.stroke();
      });
      dot(ctx, 160, 176, 40, '#f6c453');
      ctx.fillStyle = '#3b2a63';
      ctx.font = '700 50px Geist, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('¥', 160, 179);
    },
  },
  clothelo: {
    color: '#e11d74',
    draw: (ctx) => {
      // a clothes hanger
      pen(ctx, '#e11d74', 13);
      ctx.beginPath();
      ctx.arc(C, 62, 24, Math.PI, Math.PI * 2.35);
      ctx.stroke();
      line(ctx, [[C + 6, 84], [C, 104], [26, 178], [214, 178], [C, 104]]);
      ctx.stroke();
      dot(ctx, C, 104, 9, '#ffd1e3');
    },
  },
  'space-ninja': {
    color: '#e63946',
    draw: (ctx) => {
      // a shuriken
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI / 4) * i - Math.PI / 2;
        const r = i % 2 ? 34 : 104;
        const x = C + Math.cos(a) * r;
        const y = C + Math.sin(a) * r;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      dot(ctx, C, C, 16, '#000');
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  evento: {
    color: '#f97316',
    draw: (ctx) => {
      pen(ctx, '#f97316', 11);
      rr(ctx, 34, 52, 172, 156, 18);
      ctx.stroke();
      line(ctx, [[34, 96], [206, 96]]);
      ctx.stroke();
      [[82, 30, 82, 70], [158, 30, 158, 70]].forEach(([a, b, c, d]) => {
        line(ctx, [[a, b], [c, d]]);
        ctx.stroke();
      });
      for (let r = 0; r < 3; r += 1) for (let c = 0; c < 4; c += 1) dot(ctx, 66 + c * 36, 126 + r * 30, 8, r === 1 && c === 2 ? '#fed7aa' : '#f97316');
    },
  },
  'cors-proxy': {
    color: '#14b8a6',
    draw: (ctx) => {
      // two arrows passing each other
      pen(ctx, '#14b8a6', 14);
      line(ctx, [[36, 86], [196, 86]]);
      ctx.stroke();
      line(ctx, [[160, 54], [198, 86], [160, 118]]);
      ctx.stroke();
      pen(ctx, '#99f6e4', 14);
      line(ctx, [[204, 158], [44, 158]]);
      ctx.stroke();
      line(ctx, [[80, 126], [42, 158], [80, 190]]);
      ctx.stroke();
    },
  },
  'n-queen-ga': {
    color: '#eab308',
    draw: (ctx) => {
      // a queen's crown over a board row
      ctx.fillStyle = '#eab308';
      line(ctx, [[40, 150], [52, 62], [88, 116], [C, 44], [152, 116], [188, 62], [200, 150]], true);
      ctx.fill();
      [[52, 54], [C, 36], [188, 54]].forEach(([x, y]) => dot(ctx, x, y, 12, '#fde68a'));
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = i % 2 ? '#fde68a' : '#eab308';
        ctx.fillRect(40 + i * 40, 170, 40, 34);
      }
    },
  },
  // Real logos from the projects themselves (plain backgrounds are removed when sampled).
  'pocketalk-ventana': { color: '#ffd400', image: 'https://live.staticflickr.com/65535/53020376333_2b5719fc2e.jpg' },
  tribel: { color: '#2b85cf', image: 'https://live.staticflickr.com/65535/53020285535_915ef0dc8d.jpg' },
  'simba-csa': { color: '#f0a020', image: 'https://live.staticflickr.com/65535/53012612530_3747ce77e1.jpg' },
  covidease: { color: '#e04050', image: 'https://live.staticflickr.com/65535/53012710548_c1b97d9f48.jpg' },
  'c-academy-tms': { color: '#1e7fd6', image: 'https://live.staticflickr.com/65535/53324609719_205bc13f8b_w.jpg' },
  examiner: { color: '#9fe3f5', image: 'https://live.staticflickr.com/65535/53012612545_7553f6762f.jpg' },
  'qr-queen': { color: '#33a8f0', image: 'https://live.staticflickr.com/65535/53012396049_ce14507917.jpg' },
};

/* --------------------------------------------------------------- sampling */

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** The logo's pixels: which ones are "ink", and their colours. */
async function render(spec: LogoSpec): Promise<{ data: Uint8ClampedArray; ink: Uint8Array }> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const ink = new Uint8Array(S * S);

  if (spec.image) {
    const img = await loadImage(spec.image);
    // Fit the image, sample its border for the background colour, keep what differs.
    const k = Math.min(S / img.width, S / img.height);
    ctx.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k);
    const data = ctx.getImageData(0, 0, S, S).data;
    const border: number[][] = [];
    for (let i = 0; i < S; i += 6) {
      for (const [x, y] of [[i, 2], [i, S - 3], [2, i], [S - 3, i]]) {
        const p = (y * S + x) * 4;
        if (data[p + 3] > 200) border.push([data[p], data[p + 1], data[p + 2]]);
      }
    }
    for (let p = 0; p < S * S; p += 1) {
      if (data[p * 4 + 3] < 200) continue;
      const r = data[p * 4], g = data[p * 4 + 1], b = data[p * 4 + 2];
      let near = Infinity;
      for (const c of border) near = Math.min(near, Math.abs(c[0] - r) + Math.abs(c[1] - g) + Math.abs(c[2] - b));
      if (near > 90) ink[p] = 1;
    }
    // Whatever survives is the logo; recentre it at full size.
    let x0 = S, y0 = S, x1 = 0, y1 = 0;
    for (let p = 0; p < S * S; p += 1) {
      if (!ink[p]) continue;
      const x = p % S, y = (p / S) | 0;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (x1 > x0 && y1 > y0) {
      const crop = document.createElement('canvas');
      crop.width = crop.height = S;
      const cctx = crop.getContext('2d', { willReadFrequently: true })!;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const f = Math.min(200 / w, 200 / h);
      cctx.imageSmoothingEnabled = true;
      cctx.drawImage(canvas, x0, y0, w, h, (S - w * f) / 2, (S - h * f) / 2, w * f, h * f);
      const scaled = cctx.getImageData(0, 0, S, S).data;
      const mask = document.createElement('canvas');
      mask.width = mask.height = S;
      const mctx = mask.getContext('2d', { willReadFrequently: true })!;
      const maskImg = mctx.createImageData(S, S);
      for (let p = 0; p < S * S; p += 1) maskImg.data[p * 4 + 3] = ink[p] ? 255 : 0;
      mctx.putImageData(maskImg, 0, 0);
      const m2 = document.createElement('canvas');
      m2.width = m2.height = S;
      const m2ctx = m2.getContext('2d', { willReadFrequently: true })!;
      m2ctx.drawImage(mask, x0, y0, w, h, (S - w * f) / 2, (S - h * f) / 2, w * f, h * f);
      const m2data = m2ctx.getImageData(0, 0, S, S).data;
      const out = new Uint8Array(S * S);
      for (let p = 0; p < S * S; p += 1) out[p] = m2data[p * 4 + 3] > 120 ? 1 : 0;
      return { data: scaled, ink: out };
    }
    return { data, ink };
  }

  spec.draw?.(ctx);
  const data = ctx.getImageData(0, 0, S, S).data;
  for (let p = 0; p < S * S; p += 1) if (data[p * 4 + 3] > 110) ink[p] = 1;
  return { data, ink };
}

const cache = new Map<string, Promise<Cloud>>();

export function hasLogo(slug: string): boolean {
  return slug in LOGOS;
}

/** The project's logo as `count` particles: positions within ±2.3, its own colours. */
export function logoCloud(slug: string, count: number): Promise<Cloud> {
  const key = `${slug}:${count}`;
  let pending = cache.get(key);
  if (pending) return pending;
  const spec = LOGOS[slug];
  pending = (async () => {
    const { data, ink } = await render(spec);
    const brand = hexRgb(spec.color);
    const fill: number[] = [];
    const edge: number[] = [];
    for (let p = 0; p < S * S; p += 1) {
      if (!ink[p]) continue;
      const x = p % S, y = (p / S) | 0;
      const outline = !ink[p - 1] || !ink[p + 1] || !ink[p - S] || !ink[p + S] || x === 0 || y === 0;
      (outline ? edge : fill).push(p);
    }
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const body = Math.round(count * 0.9);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i += 1) {
      const k = i * 3;
      if (i < body && (fill.length || edge.length)) {
        const list = edge.length && (rand() < 0.34 || !fill.length) ? edge : fill;
        const p = list[Math.floor(rand() * list.length)];
        const x = p % S, y = (p / S) | 0;
        pos[k] = ((x + rand() - 0.5 - C) / 100) * 2.3;
        pos[k + 1] = (-(y + rand() - 0.5 - C) / 100) * 2.3;
        pos[k + 2] = (rand() < 0.5 ? -0.1 : 0.1) + (rand() - 0.5) * 0.06;
        let r = data[p * 4] / 255, g = data[p * 4 + 1] / 255, b = data[p * 4 + 2] / 255;
        // Dark ink would vanish on the night sky: draw it in the brand colour instead.
        if (0.3 * r + 0.55 * g + 0.15 * b < 0.22) [r, g, b] = brand;
        col[k] = r;
        col[k + 1] = g;
        col[k + 2] = b;
      } else {
        // a faint halo in the brand colour
        const a = rand() * Math.PI * 2, u = rand() * 2 - 1, rr2 = 2.9 + rand() * 1.1, s = Math.sqrt(1 - u * u);
        pos[k] = Math.cos(a) * s * rr2;
        pos[k + 1] = u * rr2;
        pos[k + 2] = Math.sin(a) * s * rr2 * 0.4;
        col[k] = brand[0] * 0.45;
        col[k + 1] = brand[1] * 0.45;
        col[k + 2] = brand[2] * 0.45;
      }
    }
    return { pos, col };
  })();
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
