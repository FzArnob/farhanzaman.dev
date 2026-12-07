/**
 * Point clouds the particles fly into. Every shape returns exactly `count`
 * positions and colours, so any shape can morph into any other one particle
 * for particle. Shapes are centred on the origin and fit a radius of about 2.6
 * units; the stage moves, scales and turns them.
 */

export type ShapeName =
  | 'dust'
  | 'logo'
  | 'chip'
  | 'network'
  | 'stack'
  | 'frame'
  | 'ring'
  | 'commits'
  | 'code'
  | 'grid'
  | 'wave'
  | 'chat'
  | 'plane'
  | 'bars'
  | 'gamepad'
  | 'scatter'
  /** A project's logo, registered with registerCloud() before use. */
  | `logo:${string}`;

export interface Cloud {
  pos: Float32Array;
  col: Float32Array;
}

type RGB = [number, number, number];

export const TEAL: RGB = [0, 0.83, 0.71];
export const CRIMSON: RGB = [0.99, 0.13, 0.33];
const WHITE: RGB = [0.86, 0.92, 0.98];
const MIST: RGB = [0.36, 0.45, 0.56];
const DEEP: RGB = [0.05, 0.42, 0.5];

/** Deterministic, so a shape looks the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

class Builder {
  pos: Float32Array;
  col: Float32Array;
  i = 0;
  constructor(readonly count: number) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
  }
  get full() {
    return this.i >= this.count;
  }
  add(x: number, y: number, z: number, c: RGB) {
    if (this.full) return;
    const k = this.i * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.col[k] = c[0];
    this.col[k + 1] = c[1];
    this.col[k + 2] = c[2];
    this.i += 1;
  }
  /** How many of the total a share of `fraction` is. */
  share(fraction: number) {
    return Math.round(this.count * fraction);
  }
  done(fill: (b: Builder) => void): Cloud {
    while (!this.full) fill(this);
    return { pos: this.pos, col: this.col };
  }
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

function onSphere(r: () => number, radius: number): [number, number, number] {
  const u = r() * 2 - 1;
  const t = r() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return [s * Math.cos(t) * radius, u * radius, s * Math.sin(t) * radius];
}

/* -------------------------------------------------------------------- logo */

/** The two strokes of the FZ mark, from favicon.svg (100×100, y down). */
const LOGO_TEAL: number[][] = [
  [39.663, 4.146, 39.697, 9.018, 76.933, 8.724, 68.965, 18.239, 24.452, 17.968, 24.282, 41.406, 28.734, 41.417, 29.074, 23.234, 71.35, 23.234, 90.551, 4],
  [44.556, 30.331, 39.697, 30.331, 39.392, 42.039, 58.151, 42.31, 49.608, 51.464, 23.886, 51.23, 23.886, 95.774, 44.5, 76.224, 44.488, 63.375, 40.078, 63.426, 40.078, 74.938, 28.095, 85.038, 28.282, 56.508, 50.132, 56.886, 71.35, 37.066, 44.434, 36.91],
];
const LOGO_CRIMSON: number[][] = [
  [35.809, 5.92, 35.842, 10.792, 73.078, 10.498, 65.111, 20.013, 20.598, 19.741, 20.428, 43.179, 24.88, 43.191, 25.22, 25.007, 67.496, 25.007, 86.697, 5.773],
  [40.702, 32.104, 35.842, 32.104, 35.538, 43.812, 54.297, 44.083, 45.754, 53.237, 20.032, 53.003, 20.032, 97.548, 40.645, 77.998, 40.633, 65.148, 36.224, 65.198, 36.224, 76.712, 24.241, 86.812, 24.428, 58.281, 46.276, 58.659, 67.496, 38.839, 40.579, 38.683],
];

function inside(poly: number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length / 2 - 1; i < poly.length / 2; j = i++) {
    const xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function perimeter(poly: number[]) {
  const edges: { x: number; y: number; dx: number; dy: number; len: number }[] = [];
  let total = 0;
  for (let i = 0; i < poly.length / 2; i += 1) {
    const j = (i + 1) % (poly.length / 2);
    const dx = poly[j * 2] - poly[i * 2];
    const dy = poly[j * 2 + 1] - poly[i * 2 + 1];
    const len = Math.hypot(dx, dy);
    edges.push({ x: poly[i * 2], y: poly[i * 2 + 1], dx, dy, len });
    total += len;
  }
  return { edges, total };
}

function logo(count: number): Cloud {
  const r = rng(11);
  const b = new Builder(count);
  const SIZE = 5.2;
  const map = (x: number, y: number): [number, number] => [((x - 55) / 100) * SIZE, (-(y - 50) / 100) * SIZE];

  const layer = (polys: number[][], share: number, z: number, depth: number, color: RGB, glow: RGB) => {
    const n = b.share(share);
    const fill = Math.round(n * 0.52);
    const edge = n - fill;
    // Filled faces: rejection sampling inside either stroke.
    let made = 0;
    while (made < fill) {
      const x = 18 + r() * 75;
      const y = 2 + r() * 97;
      if (!polys.some((poly) => inside(poly, x, y))) continue;
      const [px, py] = map(x, y);
      const face = r() < 0.5 ? -1 : 1;
      b.add(px, py, z + face * depth * (0.5 + r() * 0.5), mix(color, WHITE, r() * 0.25));
      made += 1;
    }
    // Edges, front and back plus the walls between: what makes it read as solid.
    const outlines = polys.map(perimeter);
    const total = outlines.reduce((sum, item) => sum + item.total, 0);
    for (let k = 0; k < edge; k += 1) {
      let d = r() * total;
      const outline = outlines.find((item) => (d -= item.total) < 0) ?? outlines[0];
      let along = r() * outline.total;
      const e = outline.edges.find((item) => (along -= item.len) < 0) ?? outline.edges[0];
      const t = r();
      const [px, py] = map(e.x + e.dx * t, e.y + e.dy * t);
      const wall = r();
      const zz = wall < 0.7 ? z + (r() < 0.5 ? -depth : depth) : z + (r() * 2 - 1) * depth;
      b.add(px, py, zz, mix(glow, WHITE, r() * 0.35));
    }
  };

  // The crimson stroke sits behind and down-left, as in the mark.
  layer(LOGO_TEAL, 0.58, 0.22, 0.16, TEAL, [0.35, 1, 0.9]);
  layer(LOGO_CRIMSON, 0.36, -0.45, 0.14, CRIMSON, [1, 0.45, 0.55]);
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 3.2 + r() * 1.5);
    bb.add(x, y, z, MIST);
  });
}

/* ------------------------------------------------------------------ shapes */

/* ----------------------------------------------- drawing helpers for shapes */

type V3 = [number, number, number];

/** n points along a straight stroke from a to b, with a little width. */
function stroke(b: Builder, r: () => number, n: number, a: V3, c: V3, color: RGB, width = 0.03) {
  for (let i = 0; i < n; i += 1) {
    const t = r();
    b.add(
      a[0] + (c[0] - a[0]) * t + gauss(r) * width,
      a[1] + (c[1] - a[1]) * t + gauss(r) * width,
      a[2] + (c[2] - a[2]) * t + gauss(r) * width,
      color
    );
  }
}

/** A polyline as one stroke, points spread by length. */
function polyline(b: Builder, r: () => number, n: number, pts: V3[], color: RGB, width = 0.03) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]));
  const total = lens.reduce((sum, l) => sum + l, 0) || 1;
  pts.slice(1).forEach((p, i) => stroke(b, r, Math.round((n * lens[i]) / total), pts[i], p, color, width));
}

function blob(b: Builder, r: () => number, n: number, at: V3, size: number, color: RGB) {
  for (let i = 0; i < n; i += 1) b.add(at[0] + gauss(r) * size, at[1] + gauss(r) * size, at[2] + gauss(r) * size, color);
}

/* ------------------------------------------------------------------ shapes */

/** A processor die: the core, its traces and the pins around the edge. */
function chip(count: number): Cloud {
  const r = rng(21);
  const b = new Builder(count);
  const D = 1.55; // half the package
  const C = 0.72; // half the core
  // package outline, front and back plate
  for (const z of [0.14, -0.14]) {
    polyline(b, r, b.share(0.08), [[-D, -D, z], [D, -D, z], [D, D, z], [-D, D, z], [-D, -D, z]], mix(TEAL, WHITE, 0.3), 0.012);
  }
  // the core: a dense grid of cells
  const cells = b.share(0.3);
  for (let i = 0; i < cells; i += 1) {
    const gx = Math.floor(r() * 6), gy = Math.floor(r() * 6);
    const x = -C + (gx + 0.5) * (C / 3) + (r() - 0.5) * 0.16;
    const y = -C + (gy + 0.5) * (C / 3) + (r() - 0.5) * 0.16;
    b.add(x, y, 0.16 + gauss(r) * 0.01, (gx + gy) % 5 === 0 ? CRIMSON : mix(TEAL, WHITE, r() * 0.5));
  }
  // pins, eight a side, and a trace from each to the core
  const pins: [V3, V3, V3][] = [];
  for (let k = 0; k < 8; k += 1) {
    const t = -D + 0.25 + (k * (2 * D - 0.5)) / 7;
    const c = -C + 0.05 + (k * (2 * C - 0.1)) / 7;
    pins.push([[t, D, 0], [t, D + 0.38, 0], [c, C, 0.14]]);
    pins.push([[t, -D, 0], [t, -D - 0.38, 0], [c, -C, 0.14]]);
    pins.push([[D, t, 0], [D + 0.38, t, 0], [C, c, 0.14]]);
    pins.push([[-D, t, 0], [-D - 0.38, t, 0], [-C, c, 0.14]]);
  }
  const each = b.share(0.42) / pins.length;
  pins.forEach(([edge, tip, core]) => {
    stroke(b, r, Math.round(each * 0.4), edge, tip, mix(WHITE, TEAL, 0.3), 0.018);
    const bend: V3 = [edge[0] === core[0] ? edge[0] : (edge[0] + core[0]) / 2, edge[1] === core[1] ? edge[1] : (edge[1] + core[1]) / 2, 0.14];
    polyline(b, r, Math.round(each * 0.6), [[edge[0], edge[1], 0.14], bend, core], mix(DEEP, TEAL, 0.5), 0.008);
  });
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.6 + r() * 0.8);
    bb.add(x, y, z * 0.4, MIST);
  });
}

/** A git history: the main line, feature branches that leave and merge back. */
function commits(count: number): Cloud {
  const r = rng(81);
  const b = new Builder(count);
  // Drawn like `git log --graph`: main on the left, feature lanes to its right,
  // each branch stepping out to its lane, running straight, and stepping back.
  const top = 2.6, step = 0.62, main = -1.0;
  const ys = Array.from({ length: 9 }, (_, i) => top - i * step);
  stroke(b, r, b.share(0.18), [main, top + 0.2, 0], [main, ys[8] - 0.2, 0], mix(TEAL, WHITE, 0.2), 0.02);
  ys.forEach((y) => blob(b, r, b.share(0.025), [main, y, 0], 0.06, mix(TEAL, WHITE, 0.6)));
  // [leave at, merge at, lane x, colour]
  const branches: [number, number, number, RGB][] = [
    [0, 3, 0.1, CRIMSON],
    [2, 7, 1.2, mix(TEAL, WHITE, 0.45)],
    [4, 6, 0.1, mix(CRIMSON, WHITE, 0.35)],
    [6, 8, 2.1, TEAL],
  ];
  branches.forEach(([from, to, lane, color]) => {
    const a = ys[from], z = ys[to];
    const pts: V3[] = [[main, a, 0], [lane, a - step * 0.5, 0], [lane, z + step * 0.5, 0], [main, z, 0]];
    polyline(b, r, b.share(0.085), pts, color, 0.02);
    for (let k = from + 1; k < to; k += 1) blob(b, r, b.share(0.02), [lane, ys[k], 0], 0.06, mix(color, WHITE, 0.4));
  });
  return b.done((bb) => {
    const y = -2.8 + r() * 5.8;
    bb.add((r() - 0.5) * 3.6, y, (r() - 0.5) * 1.6, mix(MIST, DEEP, r()));
  });
}

/** </> in three dimensions. */
function code(count: number): Cloud {
  const r = rng(91);
  const b = new Builder(count);
  const depth = (n: number, pts: V3[], color: RGB) => {
    for (const z of [-0.16, 0, 0.16]) polyline(b, r, Math.round(n / 3), pts.map((p) => [p[0], p[1], z] as V3), color, 0.035);
  };
  depth(b.share(0.3), [[-1.0, 1.15, 0], [-2.2, 0, 0], [-1.0, -1.15, 0]], TEAL);
  depth(b.share(0.3), [[1.0, 1.15, 0], [2.2, 0, 0], [1.0, -1.15, 0]], TEAL);
  depth(b.share(0.22), [[0.5, 1.5, 0], [-0.5, -1.5, 0]], CRIMSON);
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.7 + r() * 0.7);
    bb.add(x, y, z * 0.5, mix(MIST, DEEP, r()));
  });
}

/** A speech bubble with three dots: SyncBot is typing. */
function chat(count: number): Cloud {
  const r = rng(121);
  const b = new Builder(count);
  const W = 1.9, H = 1.2, R = 0.45;
  const pts: V3[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 8; i += 1) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R, 0]);
    }
  };
  corner(W - R, H - R, 0);
  corner(-W + R, H - R, Math.PI / 2);
  corner(-W + R, -H + R, Math.PI);
  pts.push([-1.0, -H, 0], [-1.45, -H - 0.75, 0], [-0.45, -H, 0]);
  corner(W - R, -H + R, (3 * Math.PI) / 2);
  pts.push(pts[0]);
  for (const z of [-0.12, 0.12]) polyline(b, r, b.share(0.22), pts.map((p) => [p[0], p[1], z] as V3), mix(TEAL, WHITE, 0.35), 0.025);
  [-0.75, 0, 0.75].forEach((x, i) => blob(b, r, b.share(0.11), [x, 0, 0], 0.13, i === 1 ? CRIMSON : mix(TEAL, WHITE, 0.5)));
  return b.done((bb) => bb.add((r() - 0.5) * 3.6, (r() - 0.5) * 2.2, -0.3 + gauss(r) * 0.05, mix(DEEP, MIST, r() * 0.6)));
}

/** A paper plane on its way, with a dotted trail. */
function plane(count: number): Cloud {
  const r = rng(131);
  const b = new Builder(count);
  const nose: V3 = [2.1, 0.9, 0];
  const left: V3 = [-1.5, 0.25, 1.25];
  const right: V3 = [-1.5, 0.25, -1.1];
  const keel: V3 = [-1.15, -0.45, 0.05];
  const tri = (n: number, a: V3, c: V3, d: V3, color: RGB) => {
    for (let i = 0; i < n; i += 1) {
      let u = r(), v = r();
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      b.add(a[0] + (c[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (c[1] - a[1]) * u + (d[1] - a[1]) * v, a[2] + (c[2] - a[2]) * u + (d[2] - a[2]) * v, color);
    }
  };
  tri(b.share(0.22), nose, left, keel, mix(TEAL, WHITE, 0.35));
  tri(b.share(0.18), nose, right, keel, mix(DEEP, TEAL, 0.6));
  polyline(b, r, b.share(0.12), [left, nose, right], WHITE, 0.012);
  stroke(b, r, b.share(0.06), nose, keel, CRIMSON, 0.012);
  // the trail it leaves
  const trail = b.share(0.22);
  for (let i = 0; i < trail; i += 1) {
    const t = r();
    if (Math.floor(t * 22) % 2) continue;
    b.add(-1.6 - t * 1.8, 0.1 - Math.sin(t * Math.PI) * 0.9 - t * 0.6, 0.6 * t + gauss(r) * 0.02, mix(MIST, TEAL, 1 - t));
  }
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.8 + r() * 0.8);
    bb.add(x, y, z * 0.5, mix(MIST, DEEP, r()));
  });
}

/** Results: bars that rise, and the trend over them. */
function bars(count: number): Cloud {
  const r = rng(141);
  const b = new Builder(count);
  const heights = [0.9, 1.5, 1.25, 2.1, 2.9];
  const w = 0.5, d = 0.5, gap = 0.82;
  heights.forEach((h, i) => {
    const x = (i - 2) * gap;
    const n = b.share(0.13);
    const color = i === heights.length - 1 ? CRIMSON : mix(TEAL, WHITE, i * 0.08);
    for (let k = 0; k < n; k += 1) {
      const face = Math.floor(r() * 3);
      const y = -1.5 + r() * h;
      if (face === 0) b.add(x + (r() - 0.5) * w, y, d / 2, color);
      else if (face === 1) b.add(x + (r() < 0.5 ? -w / 2 : w / 2), y, (r() - 0.5) * d, mix(color, DEEP, 0.4));
      else b.add(x + (r() - 0.5) * w, -1.5 + h, (r() - 0.5) * d, mix(color, WHITE, 0.4));
    }
  });
  polyline(b, r, b.share(0.1), heights.map((h, i) => [(i - 2) * gap, -1.5 + h + 0.35, 0] as V3), WHITE, 0.015);
  stroke(b, r, b.share(0.06), [-2.2, -1.5, 0], [2.2, -1.5, 0], MIST, 0.01);
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.8 + r() * 0.8);
    bb.add(x, y, z * 0.5, mix(MIST, DEEP, r()));
  });
}

/** A game controller: body, d-pad, four buttons, two sticks. */
function gamepad(count: number): Cloud {
  const r = rng(151);
  const b = new Builder(count);
  const outline: V3[] = [];
  for (let i = 0; i <= 64; i += 1) {
    const a = (i / 64) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // a wide rounded body whose lower corners swell into grips
    const x = Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 2.3;
    const y = Math.sign(s) * Math.pow(Math.abs(s), 0.8) * 1.05 - (s < 0 ? Math.abs(c) ** 6 * 0.75 : 0);
    outline.push([x, y, 0]);
  }
  for (const z of [-0.14, 0.14]) polyline(b, r, b.share(0.2), outline.map((p) => [p[0], p[1], z] as V3), mix(TEAL, WHITE, 0.3), 0.02);
  // d-pad
  stroke(b, r, b.share(0.06), [-1.6, 0.25, 0.14], [-0.9, 0.25, 0.14], WHITE, 0.07);
  stroke(b, r, b.share(0.06), [-1.25, -0.1, 0.14], [-1.25, 0.6, 0.14], WHITE, 0.07);
  // buttons
  ([[1.25, 0.6], [1.6, 0.25], [1.25, -0.1], [0.9, 0.25]] as const).forEach(([x, y], i) =>
    blob(b, r, b.share(0.05), [x, y, 0.14], 0.07, i % 2 ? CRIMSON : TEAL)
  );
  // sticks
  [[-0.55, -0.45], [0.55, -0.45]].forEach(([x, y]) => {
    const n = b.share(0.06);
    for (let i = 0; i < n; i += 1) {
      const a = r() * Math.PI * 2;
      b.add(x + Math.cos(a) * 0.28, y + Math.sin(a) * 0.28, 0.14 + gauss(r) * 0.02, mix(WHITE, TEAL, 0.4));
    }
  });
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.8 + r() * 0.8);
    bb.add(x, y, z * 0.5, mix(MIST, DEEP, r()));
  });
}

function network(count: number): Cloud {
  const r = rng(31);
  const b = new Builder(count);
  const layers = [4, 6, 6, 3];
  const xs = [-2.5, -0.85, 0.85, 2.5];
  const nodes = layers.map((n, li) =>
    Array.from({ length: n }, (_, k) => [xs[li], (k - (n - 1) / 2) * 0.82, (r() - 0.5) * 0.9] as [number, number, number])
  );
  const nodeShare = b.share(0.34);
  const flat = nodes.flat();
  for (let i = 0; i < nodeShare; i += 1) {
    const n = flat[i % flat.length];
    b.add(n[0] + gauss(r) * 0.07, n[1] + gauss(r) * 0.07, n[2] + gauss(r) * 0.07, mix(TEAL, WHITE, r() * 0.5));
  }
  const edges: [number[], number[], boolean][] = [];
  for (let li = 0; li < nodes.length - 1; li += 1)
    for (const a of nodes[li]) for (const c of nodes[li + 1]) edges.push([a, c, r() < 0.12]);
  return b.done((bb) => {
    const [a, c, hot] = edges[Math.floor(r() * edges.length)];
    const t = r();
    bb.add(
      a[0] + (c[0] - a[0]) * t + gauss(r) * 0.012,
      a[1] + (c[1] - a[1]) * t + gauss(r) * 0.012,
      a[2] + (c[2] - a[2]) * t + gauss(r) * 0.012,
      hot ? CRIMSON : mix(MIST, DEEP, r())
    );
  });
}

function stack(count: number): Cloud {
  const r = rng(51);
  const b = new Builder(count);
  const plates = 5;
  const w = 3.5, d = 2.3, gap = 0.82;
  return b.done((bb) => {
    const i = Math.floor(r() * plates);
    const y = (i - (plates - 1) / 2) * gap;
    const c = mix(TEAL, CRIMSON, i / (plates - 1));
    if (r() < 0.42) {
      // the plate's rim
      const side = Math.floor(r() * 4);
      const t = r() - 0.5;
      const x = side < 2 ? t * w : (side === 2 ? -0.5 : 0.5) * w;
      const z = side < 2 ? (side === 0 ? -0.5 : 0.5) * d : t * d;
      bb.add(x, y, z, mix(c, WHITE, 0.35));
    } else {
      bb.add((r() - 0.5) * w, y + gauss(r) * 0.015, (r() - 0.5) * d, mix(c, DEEP, r() * 0.6));
    }
  });
}

function frame(count: number): Cloud {
  const r = rng(61);
  const b = new Builder(count);
  const W = 4.4, H = 2.9;
  const rect = (n: number, x0: number, y0: number, x1: number, y1: number, z: number, c: RGB, filled: boolean) => {
    const pw = x1 - x0, ph = y1 - y0;
    for (let k = 0; k < n; k += 1) {
      if (filled) {
        b.add(x0 + r() * pw, y0 + r() * ph, z + gauss(r) * 0.02, c);
      } else {
        const p = r() * 2 * (pw + ph);
        let x: number, y: number;
        if (p < pw) [x, y] = [x0 + p, y0];
        else if (p < pw + ph) [x, y] = [x1, y0 + (p - pw)];
        else if (p < 2 * pw + ph) [x, y] = [x1 - (p - pw - ph), y1];
        else [x, y] = [x0, y1 - (p - 2 * pw - ph)];
        b.add(x, y, z, c);
      }
    }
  };
  const x0 = -W / 2, y0 = -H / 2, x1 = W / 2, y1 = H / 2;
  rect(b.share(0.24), x0, y0, x1, y1, 0, mix(TEAL, WHITE, 0.3), false);
  rect(b.share(0.05), x0, y1 - 0.32, x1, y1 - 0.31, 0, MIST, true);
  [0, 1, 2].forEach((k) => rect(b.share(0.012), x0 + 0.18 + k * 0.18, y1 - 0.19, x0 + 0.24 + k * 0.18, y1 - 0.13, 0.02, k === 0 ? CRIMSON : TEAL, true));
  rect(b.share(0.1), x0 + 0.15, y0 + 0.15, x0 + 1.05, y1 - 0.45, 0.18, mix(DEEP, TEAL, 0.4), true);
  rect(b.share(0.1), x0 + 1.25, y1 - 1.25, x1 - 0.15, y1 - 0.5, 0.32, mix(TEAL, WHITE, 0.5), false);
  for (let k = 0; k < 3; k += 1) {
    const cx = x0 + 1.25 + k * 1.03;
    rect(b.share(0.07), cx, y0 + 0.18, cx + 0.9, y0 + 1.25, 0.45, k === 1 ? CRIMSON : mix(TEAL, WHITE, 0.2), false);
  }
  return b.done((bb) => bb.add(x0 + r() * W, y0 + r() * H, -0.25 + gauss(r) * 0.03, mix(DEEP, MIST, r())));
}

function ring(count: number): Cloud {
  const r = rng(71);
  const b = new Builder(count);
  const R = 2.0;
  const knots = b.share(0.26);
  for (let i = 0; i < knots; i += 1) {
    const a = (i % 4) * (Math.PI / 2) + Math.PI / 2;
    b.add(Math.cos(a) * R + gauss(r) * 0.12, Math.sin(a) * R + gauss(r) * 0.12, gauss(r) * 0.12, i % 4 === 3 ? CRIMSON : mix(TEAL, WHITE, 0.4));
  }
  return b.done((bb) => {
    const a = r() * Math.PI * 2;
    const tube = r() * Math.PI * 2;
    const rr = 0.12 * Math.sqrt(r());
    const x = (R + Math.cos(tube) * rr) * Math.cos(a);
    const y = (R + Math.cos(tube) * rr) * Math.sin(a);
    bb.add(x, y, Math.sin(tube) * rr, mix(DEEP, TEAL, 0.5 + 0.5 * Math.sin(a * 2)));
  });
}

function grid(count: number): Cloud {
  const r = rng(101);
  const b = new Builder(count);
  const cols = 7, rows = 5, layers = 3;
  return b.done((bb) => {
    const cx = Math.floor(r() * cols), cy = Math.floor(r() * rows), cz = Math.floor(r() * layers);
    const x = (cx - (cols - 1) / 2) * 0.85, y = (cy - (rows - 1) / 2) * 0.85, z = (cz - 1) * 0.85;
    const hot = (cx * 7 + cy * 3 + cz) % 11 === 0;
    const s = 0.16;
    bb.add(x + (r() - 0.5) * s, y + (r() - 0.5) * s, z + (r() - 0.5) * s, hot ? CRIMSON : mix(TEAL, DEEP, cz / 2));
  });
}

function wave(count: number): Cloud {
  const r = rng(111);
  const b = new Builder(count);
  return b.done((bb) => {
    const x = (r() - 0.5) * 7, z = (r() - 0.5) * 4.4;
    const y = 0.42 * Math.sin(x * 1.3) * Math.cos(z * 1.1) + 0.18 * Math.sin(x * 3.1 + z * 2);
    bb.add(x, y, z, mix(DEEP, y > 0.2 ? CRIMSON : TEAL, 0.4 + y));
  });
}

function dust(count: number): Cloud {
  const r = rng(141);
  const b = new Builder(count);
  return b.done((bb) => bb.add((r() - 0.5) * 16, (r() - 0.5) * 10, -4 + r() * 6, mix(MIST, DEEP, r())));
}

function scatter(count: number): Cloud {
  const r = rng(151);
  const b = new Builder(count);
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 1.5 + r() * 3.5);
    bb.add(x, y, z, r() < 0.08 ? CRIMSON : mix(MIST, TEAL, r() * 0.5));
  });
}

const BUILDERS: Record<ShapeName, (count: number) => Cloud> = {
  dust,
  logo,
  chip,
  network,
  stack,
  frame,
  ring,
  commits,
  code,
  grid,
  wave,
  chat,
  plane,
  bars,
  gamepad,
  scatter,
};

const cache = new Map<string, Cloud>();

const custom = new Map<string, Cloud>();

/** Makes a ready-made cloud (a project's logo) available as a shape. */
export function registerCloud(name: `logo:${string}`, cloud: Cloud) {
  custom.set(`${name}:${cloud.pos.length / 3}`, cloud);
}

export function shape(name: ShapeName, count: number): Cloud {
  if (name.startsWith('logo:')) return custom.get(`${name}:${count}`) ?? shape('scatter', count);
  const key = `${name}:${count}`;
  let cloud = cache.get(key);
  if (!cloud) {
    cloud = BUILDERS[name as Exclude<ShapeName, `logo:${string}`>](count);
    cache.set(key, cloud);
  }
  return cloud;
}
