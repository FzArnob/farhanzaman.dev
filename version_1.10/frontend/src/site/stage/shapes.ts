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
  | 'engineer'
  | 'agents'
  | 'ring'
  | 'climb'
  | 'code'
  | 'grid'
  | 'wave'
  | 'chat'
  | 'plane'
  | 'bars'
  | 'gamepad'
  | 'scatter'
  | 'halo'
  | 'ascent'
  /** A project's logo, registered with registerCloud() before use. */
  | `logo:${string}`;

export interface Cloud {
  pos: Float32Array;
  col: Float32Array;
  /** 1 for particles that twist about the pose's axis (Pose.twist), 0 for the rest. */
  twist?: Float32Array;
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
  twist: Float32Array;
  /** While true, added particles are marked to twist (see Cloud.twist). */
  twisting = false;
  private twisted = false;
  i = 0;
  constructor(readonly count: number) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.twist = new Float32Array(count);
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
    if (this.twisting) {
      this.twist[this.i] = 1;
      this.twisted = true;
    }
    this.i += 1;
  }
  /** How many of the total a share of `fraction` is. */
  share(fraction: number) {
    return Math.round(this.count * fraction);
  }
  /**
   * Fills the remaining particles with `fill`. With `dust` below 1, only that
   * share of them goes to the fill (a shape's dust); the rest are laid onto the
   * shape's own particles, so its lines come out denser and sharper.
   */
  done(fill: (b: Builder) => void, dust = 1): Cloud {
    const drawn = this.i;
    const stopAt = dust >= 1 || drawn === 0 ? this.count : this.i + Math.round((this.count - this.i) * dust);
    while (!this.full && this.i < stopAt) fill(this);
    let seed = 0x9e3779b9 ^ drawn;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    while (!this.full) {
      const j = Math.floor(next() * drawn);
      const k = j * 3;
      this.twisting = this.twist[j] === 1;
      this.add(
        this.pos[k] + (next() - 0.5) * 0.012,
        this.pos[k + 1] + (next() - 0.5) * 0.012,
        this.pos[k + 2] + (next() - 0.5) * 0.012,
        [this.col[k], this.col[k + 1], this.col[k + 2]]
      );
    }
    this.twisting = false;
    return { pos: this.pos, col: this.col, ...(this.twisted ? { twist: this.twist } : {}) };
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
  }, 0.35);
}

/* ------------------------------------------------------------------ shapes */

/* ----------------------------------------------- drawing helpers for shapes */

type V3 = [number, number, number];

/** How much of a stroke's stated width its particles actually spread over: lines stay crisp. */
const LINE_SPREAD = 0.55;

/** n points along a straight stroke from a to b, with a little width. */
function stroke(b: Builder, r: () => number, n: number, a: V3, c: V3, color: RGB, width = 0.03) {
  width *= LINE_SPREAD;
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
  }, 0.35);
}

/**
 * Climbing the stairs: a walking figure on a four-step staircase, drawn as
 * filled limbs like a pictogram. Laid out from a 540px sketch (y down), so the
 * numbers below read like the drawing; the top step is the goal, in crimson.
 */
function climb(count: number): Cloud {
  const r = rng(83);
  const b = new Builder(count);
  const S = 1 / 72;
  const at = (x: number, y: number, z = 0): V3 => [(x - 268) * S, (268 - y) * S, z];
  // A filled capsule from a to c: every point lands inside the limb, not on its edge.
  const limb = (n: number, a: [number, number], c: [number, number], radius: number, color: RGB) => {
    const pa = at(a[0], a[1]);
    const pc = at(c[0], c[1]);
    const rad = radius * S;
    for (let i = 0; i < n; i += 1) {
      const t = r();
      const ang = r() * Math.PI * 2;
      const rr = rad * Math.sqrt(r());
      b.add(
        pa[0] + (pc[0] - pa[0]) * t + Math.cos(ang) * rr,
        pa[1] + (pc[1] - pa[1]) * t + Math.sin(ang) * rr,
        gauss(r) * 0.07,
        color
      );
    }
  };
  const body = mix(TEAL, WHITE, 0.55);
  const lit = mix(TEAL, WHITE, 0.8);

  // The staircase: a base, then four risers and treads, with depth so it holds up as it turns.
  const stairs: [number, number][] = [
    [120, 440], [178, 440], [178, 396], [236, 396], [236, 352], [294, 352], [294, 308], [352, 308], [352, 266],
  ];
  for (const z of [-0.32, 0, 0.32]) {
    polyline(b, r, b.share(0.1), stairs.map(([x, y]) => at(x, y, z)), mix(TEAL, DEEP, Math.abs(z) * 1.6), 0.058);
  }
  // The landing at the top: where he's headed.
  for (const z of [-0.32, 0, 0.32]) stroke(b, r, b.share(0.03), at(352, 266, z), at(416, 266, z), CRIMSON, 0.058);
  // Tread edges across the depth, so each step reads as a step.
  stairs.slice(1).forEach(([x, y], i) => {
    if (i % 2 === 1) stroke(b, r, b.share(0.006), at(x, y, -0.32), at(x, y, 0.32), mix(TEAL, WHITE, 0.3), 0.03);
  });

  // The figure, leaning into the climb.
  const head: [number, number] = [222, 112];
  const headR = 27 * S;
  for (let i = 0, n = b.share(0.08); i < n; i += 1) {
    const ang = r() * Math.PI * 2;
    const rr = headR * Math.sqrt(r());
    const c = at(head[0], head[1]);
    b.add(c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr, gauss(r) * 0.08, lit);
  }
  limb(b.share(0.13), [214, 160], [222, 245], 22, body); // torso
  limb(b.share(0.05), [204, 172], [176, 212], 11, body); // back arm, upper
  limb(b.share(0.04), [176, 212], [156, 244], 10, body); // back arm, lower
  limb(b.share(0.06), [228, 180], [296, 212], 11, body); // front arm, reaching ahead
  limb(b.share(0.06), [226, 244], [262, 270], 13, body); // front thigh, raised
  limb(b.share(0.05), [262, 270], [262, 340], 12, body); // front shin, foot on the next step
  limb(b.share(0.09), [214, 248], [194, 384], 13, body); // back leg, pushing off the step below

  // A little dust around it, like every other shape.
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.7 + r() * 0.9);
    bb.add(x, y * 0.9, z * 0.4, mix(MIST, DEEP, r()));
  }, 0.35);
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
  }, 0.35);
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
  return b.done((bb) => bb.add((r() - 0.5) * 3.6, (r() - 0.5) * 2.2, -0.3 + gauss(r) * 0.05, mix(DEEP, MIST, r() * 0.6)), 0.35);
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
  }, 0.35);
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
  }, 0.35);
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
  }, 0.35);
}

/**
 * An engineer at a laptop, with an AI icon beside them (half a brain joined to
 * a chip, with circuit traces): the "what I do" pictogram, drawn as line strokes
 * like a line icon. Laid out from a 612px sketch (y down)
 * so the numbers read like the drawing; a little depth so it holds as it turns.
 */
function engineer(count: number): Cloud {
  const r = rng(43);
  const b = new Builder(count);
  const S = 1 / 70;
  const at = (x: number, y: number, z = 0): V3 => [(x - 300) * S, (300 - y) * S, z];
  const line = mix(TEAL, WHITE, 0.55);
  const W = 0.035;
  const layers = [-0.1, 0.1];
  const trace = (share: number, pts: [number, number][], color: RGB, width = W) => {
    for (const z of layers) polyline(b, r, Math.round(b.share(share) / layers.length), pts.map(([x, y]) => at(x, y, z)), color, width);
  };
  /** A circle's outline as points. */
  const loop = (cx: number, cy: number, rad: number, steps = 48): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      out.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
    }
    return out;
  };

  // Head and shoulders, with the V of the collar.
  trace(0.12, loop(262, 190, 36), line);
  // The right shoulder stops where the AI chip begins, as the gear covered it in the icon.
  trace(0.16, [[184, 372], [179, 302], [196, 262], [236, 246], [262, 290], [288, 246], [322, 259]], line);
  // The laptop: a slanted screen, its top edge, and the desk line.
  trace(0.07, [[306, 318], [210, 318], [222, 388]], line);
  trace(0.08, [[160, 390], [300, 390]], line);
  blob(b, r, b.share(0.025), at(262, 355), 0.07, mix(TEAL, WHITE, 0.8));
  // The AI icon: half a brain joined to a chip, with circuit traces. Laid out from
  // its own 960px drawing (y down) and set where it sits beside the laptop.
  const ai = (x: number, y: number): [number, number] => [412 + (x - 515) * 0.3, 362 + (y - 488) * 0.3];
  const fine = 0.024; // finer than the figure, so small rings read as rings
  const path = (pts: [number, number][]) => pts.map(([x, y]) => ai(x, y));
  /** An arc of the drawing's circle (cx, cy, r) from a0 to a1 degrees, y down. */
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number, steps = 14): [number, number][] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad] as [number, number];
    });
  const brainLine = line;
  const accent = mix(CRIMSON, WHITE, 0.15);
  const wire = mix(TEAL, WHITE, 0.35);

  // The brain: its straight right edge, then the lobes round the outside, top to
  // bottom, with a notch between each pair so every lobe reads on its own.
  trace(0.035, path([[462, 745], [462, 250]]), brainLine, fine);
  trace(0.12, path([
    ...arc(400, 250, 62, 0, -180, 10), // top lobe
    [326, 272],
    ...arc(300, 345, 70, -80, -200, 12), // upper left lobe
    [238, 410],
    ...arc(255, 495, 78, -110, -235, 12), // middle left lobe
    [222, 585],
    ...arc(285, 640, 68, -160, -275, 10), // lower left lobe
    [300, 705],
    ...arc(372, 712, 78, 170, 75, 12), // bottom lobe
    [440, 785],
    [462, 745],
  ]), brainLine, fine);
  // The folds inside.
  trace(0.01, path(arc(380, 278, 32, -40, 70, 8)), brainLine, fine);
  trace(0.01, path(arc(335, 370, 40, -110, -220, 8)), brainLine, fine);
  trace(0.012, path([[330, 410], [355, 440], [400, 445], [455, 440]]), brainLine, fine);
  trace(0.01, path(arc(278, 492, 32, -100, -250, 8)), brainLine, fine);
  trace(0.008, path([[330, 540], [400, 535]]), brainLine, fine);
  trace(0.008, path([[380, 578], [440, 615]]), brainLine, fine);
  trace(0.01, path(arc(370, 690, 40, 30, 150, 8)), brainLine, fine);

  // The chip: an outer bracket open to the brain, and one inside it.
  trace(0.045, path([[505, 322], [655, 322], [655, 655], [505, 655]]), accent, fine);
  trace(0.03, path([[525, 370], [600, 370], [600, 605], [525, 605]]), accent, fine);

  // Seven traces, each to a round terminal.
  const traces: [number, number][][] = [
    [[550, 275], [550, 238]],
    [[625, 278], [625, 248], [678, 205]],
    [[695, 378], [728, 378], [748, 342], [788, 342]],
    [[695, 490], [762, 490]],
    [[695, 598], [728, 598], [748, 635], [788, 635]],
    [[550, 700], [550, 742]],
    [[625, 700], [625, 730], [678, 772]],
  ];
  const ends: [number, number][] = [[550, 210], [697, 185], [815, 342], [790, 490], [815, 635], [550, 770], [697, 790]];
  traces.forEach((pts) => trace(0.0085, path(pts), wire, fine));
  ends.forEach(([x, y]) => trace(0.0075, loop(...ai(x, y), 25 * 0.3, 18), mix(TEAL, WHITE, 0.7), fine));

  // A little dust around it, like every other shape.
  return b.done((bb) => {
    const [x, y, z] = onSphere(r, 2.7 + r() * 0.9);
    bb.add(x, y * 0.9, z * 0.4, mix(MIST, DEEP, r()));
  }, 0.35);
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

/**
 * A wide, loose halo around the edges of the screen: where the particles wait
 * before a shape gathers out of them with the scroll (see Pose.assemble).
 */
function halo(count: number): Cloud {
  const r = rng(161);
  const b = new Builder(count);
  return b.done((bb) => {
    const a = r() * Math.PI * 2;
    // Just round the edges of a wide screen, so the waiting particles can be seen.
    const rad = 3.6 + r() * 2.4;
    bb.add(Math.cos(a) * rad * 1.3, Math.sin(a) * rad * 0.8, (r() - 0.5) * 2, mix(MIST, TEAL, r() * 0.45));
  });
}

/* --------------------------------------------------------------- animated */

/**
 * A shape that moves. Given how far along it is (`at`: for the staircase, how
 * many steps have gone by) and how far it has evolved (`evolve`, 0..1), it
 * rewrites every particle's place and colour in place. The stage calls it each
 * frame while the shape holds the screen (Pose.animate); every particle keeps
 * its role, so the motion is smooth. It may return markers (the agents' heads)
 * for the page to label.
 */
export type Animator = (pos: Float32Array, col: Float32Array, at: number, evolve: number) => Marker[] | void;

/** A point an animator reports each frame, in the shape's own units, for the page to label. */
export type Marker = [number, number, number];

const animators = new Map<string, Animator>();

/** The animator behind a shape, or null for a still one. */
export function animator(name: ShapeName, count: number): Animator | null {
  if (name !== 'ascent' && name !== 'agents') return null;
  const key = `${name}:${count}`;
  let move = animators.get(key);
  if (!move) {
    move = name === 'ascent' ? ascentAnimator(count) : agentsAnimator(count);
    animators.set(key, move);
  }
  return move;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Someone climbing an endless staircase. The stairs travel down and to the
 * left, a step at a time; new ones arrive at the top right, old ones fade out
 * at the bottom left, and the top steps glow as the goal. The climber walks it
 * properly: one foot planted on a stair, riding down with it, while the other
 * lifts in an arc onto the next step up, then they swap. Arms swing against the
 * legs. The further they've evolved, the brighter they get.
 */
function ascentAnimator(count: number): Animator {
  const r = rng(131);
  const W = 0.55; // a step's run
  const H = 0.38; // and its rise
  const SLOTS = 11; // steps in view
  const nStairs = Math.round(count * 0.56);
  const nBody = Math.round(count * 0.36);
  const nDust = count - nStairs - nBody;

  // Each stair particle keeps its step slot, its place along the step's L, and a depth.
  const slot = new Float32Array(nStairs);
  const along = new Float32Array(nStairs);
  const depth = new Float32Array(nStairs);
  const jit = new Float32Array(nStairs * 2);
  for (let i = 0; i < nStairs; i += 1) {
    slot[i] = Math.floor(r() * SLOTS);
    along[i] = r();
    depth[i] = (r() - 0.5) * 0.5;
    jit[i * 2] = gauss(r) * 0.01;
    jit[i * 2 + 1] = gauss(r) * 0.01;
  }

  // The body as capsules: [weight, radius]. Limbs ending A are the near side, B the far side.
  const LIMBS: [string, number, number][] = [
    ['torso', 0.19, 0.12],
    ['head', 0.13, 0.19],
    ['thighA', 0.08, 0.07],
    ['shinA', 0.07, 0.06],
    ['thighB', 0.08, 0.07],
    ['shinB', 0.07, 0.06],
    ['armUA', 0.055, 0.05],
    ['armLA', 0.045, 0.045],
    ['armUB', 0.055, 0.05],
    ['armLB', 0.045, 0.045],
  ];
  const total = LIMBS.reduce((sum, [, w]) => sum + w, 0);
  const limbOf = new Uint8Array(nBody);
  const bt = new Float32Array(nBody);
  const boff = new Float32Array(nBody);
  const bz = new Float32Array(nBody);
  for (let i = 0; i < nBody; i += 1) {
    let pick = r() * total;
    let l = 0;
    while (l < LIMBS.length - 1 && pick > LIMBS[l][1]) pick -= LIMBS[l++][1];
    limbOf[i] = l;
    bt[i] = r();
    boff[i] = r() * 2 - 1;
    bz[i] = gauss(r) * 0.04;
  }

  // Dust that holds still.
  const dust = new Float32Array(nDust * 3);
  for (let i = 0; i < nDust; i += 1) {
    const [x, y, z] = onSphere(r, 2.9 + r() * 0.8);
    dust.set([x, y * 0.8, z * 0.4], i * 3);
  }

  const L1 = 0.6; // thigh
  const L2 = 0.6; // shin
  /** Knee for a leg from hip to foot, bending forward (+x). */
  const knee = (hx: number, hy: number, fx: number, fy: number): [number, number] => {
    let dx = fx - hx, dy = fy - hy;
    let d = Math.hypot(dx, dy);
    const reach = L1 + L2 - 0.002;
    if (d > reach) {
      dx *= reach / d;
      dy *= reach / d;
      d = reach;
    }
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const mx = hx + (a * dx) / d, my = hy + (a * dy) / d;
    return [mx + (-dy / d) * h, my + (dx / d) * h];
  };

  return (pos, col, at, evolve) => {
    const phase = at - Math.floor(at);
    const stanceIsA = ((Math.floor(at) % 2) + 2) % 2 === 0;

    // --- the stairs, travelling down a step per unit of `at`
    const tread = W / (W + H);
    for (let i = 0; i < nStairs; i += 1) {
      const k = slot[i] - (SLOTS - 1) / 2 - phase;
      const u = along[i];
      let x = k * W, y = k * H;
      if (u < tread) x += (u / tread) * W;
      else {
        x += W;
        y += ((u - tread) / (1 - tread)) * H;
      }
      const edge = Math.abs(k + 0.5) / (SLOTS / 2);
      const fade = clamp01((1 - edge) * 2.4);
      const goal = clamp01((k - 2.4) / 1.6);
      const c = mix(mix(TEAL, WHITE, 0.2), CRIMSON, goal * 0.85);
      const o = i * 3;
      pos[o] = x + jit[i * 2];
      pos[o + 1] = y + jit[i * 2 + 1];
      pos[o + 2] = depth[i];
      col[o] = c[0] * fade;
      col[o + 1] = c[1] * fade;
      col[o + 2] = c[2] * fade;
    }

    // --- the climber
    // The planted foot starts on the step above centre and rides down with it;
    // the free foot swings from the step below up to the step above.
    const upX = W * 1.4, upY = H;
    const stance: [number, number] = [upX - phase * W, upY - phase * H];
    const lift = Math.sin(Math.PI * phase);
    const glide = phase * phase * (3 - 2 * phase);
    const swing: [number, number] = [upX - W + glide * W + lift * 0.06, upY - H + glide * H + lift * 0.24];
    const hipX = upX - 0.2, hipY = upY + 0.72 + lift * 0.04;
    const footA = stanceIsA ? stance : swing;
    const footB = stanceIsA ? swing : stance;
    const kneeA = knee(hipX, hipY, footA[0], footA[1]);
    const kneeB = knee(hipX, hipY, footB[0], footB[1]);
    const neckX = hipX + 0.16, neckY = hipY + 0.86;
    const headX = neckX + 0.07, headY = neckY + 0.27;
    const shX = neckX - 0.02, shY = neckY - 0.07;
    // Arms swing against the legs: one stride (two steps) per full swing.
    const sw = Math.cos(Math.PI * at);
    const arm = (theta: number): [number, number, number, number] => {
      const ex = shX + Math.sin(theta) * 0.4, ey = shY - Math.cos(theta) * 0.4;
      return [ex, ey, ex + Math.sin(theta + 0.55) * 0.36, ey - Math.cos(theta + 0.55) * 0.36];
    };
    const armA = arm(0.15 + 0.5 * sw);
    const armB = arm(0.15 - 0.5 * sw);
    const ends: [number, number, number, number][] = [
      [hipX, hipY, neckX, neckY], // torso
      [headX, headY, headX, headY], // head
      [hipX, hipY, kneeA[0], kneeA[1]],
      [kneeA[0], kneeA[1], footA[0], footA[1]],
      [hipX, hipY, kneeB[0], kneeB[1]],
      [kneeB[0], kneeB[1], footB[0], footB[1]],
      [shX, shY, armA[0], armA[1]],
      [armA[0], armA[1], armA[2], armA[3]],
      [shX, shY, armB[0], armB[1]],
      [armB[0], armB[1], armB[2], armB[3]],
    ];
    // Brighter the further they've evolved.
    const near = mix(mix(TEAL, DEEP, 0.25), mix(TEAL, WHITE, 0.75), evolve);
    const far = mix(near, DEEP, 0.4);
    for (let i = 0; i < nBody; i += 1) {
      const l = limbOf[i];
      const [ax, ay, cx, cy] = ends[l];
      const radius = LIMBS[l][2];
      const o = (nStairs + i) * 3;
      let x: number, y: number;
      if (l === 1) {
        const a = bt[i] * Math.PI * 2;
        const rr = radius * Math.sqrt(Math.abs(boff[i]));
        x = ax + Math.cos(a) * rr;
        y = ay + Math.sin(a) * rr;
      } else {
        const t = bt[i];
        const len = Math.hypot(cx - ax, cy - ay) || 1;
        x = ax + (cx - ax) * t + (-(cy - ay) / len) * boff[i] * radius;
        y = ay + (cy - ay) * t + ((cx - ax) / len) * boff[i] * radius;
      }
      const isFar = LIMBS[l][0].endsWith('B');
      const c = isFar ? far : near;
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = bz[i] + (isFar ? -0.09 : 0.09);
      col[o] = c[0];
      col[o + 1] = c[1];
      col[o + 2] = c[2];
    }

    // --- dust
    for (let i = 0; i < nDust; i += 1) {
      const o = (nStairs + nBody + i) * 3;
      pos[o] = dust[i * 3];
      pos[o + 1] = dust[i * 3 + 1];
      pos[o + 2] = dust[i * 3 + 2];
      col[o] = MIST[0] * 0.7;
      col[o + 1] = MIST[1] * 0.7;
      col[o + 2] = MIST[2] * 0.7;
    }
  };
}

/** The agents hang round this axis, tipped clockwise from upright. */
const AGENT_TILT = 0.42;
const AGENT_AXIS: [number, number] = [Math.sin(AGENT_TILT), Math.cos(AGENT_TILT)];
/**
 * Four agents: [anchor height up the axis, thread length at the start and at
 * the end of the section, phase round the axis, colour]. Each falls at its own
 * pace, so the heads stay apart.
 */
const AGENT_THREADS: [number, number, number, number, RGB][] = [
  [2.35, 0.7, 3.2, 0, [0.22, 0.86, 1.0]],
  [2.25, 1.3, 3.9, Math.PI / 2, [0.36, 0.55, 1.0]],
  [2.45, 1.95, 4.6, Math.PI, TEAL],
  [2.3, 2.6, 5.2, Math.PI * 1.5, CRIMSON],
];
const AGENT_RADIUS = 0.58;
const AGENT_WIND = 1.55; // radians round the axis per unit down it

/**
 * Agents at work, each on a long thin thread. As the section scrolls, every
 * agent's glowing head falls and spirals round the axis, paying out thread
 * behind it: the thread is fixed in place, so what's drawn above stays put and
 * only grows at the bottom. The thread is brightest just behind the head and
 * fades towards its anchor. The heads are reported as markers, so the page can
 * label them (WorkAgents in Home.tsx).
 */
function agentsAnimator(count: number): Animator {
  const r = rng(97);
  const [ax, ay] = AGENT_AXIS;
  const n = AGENT_THREADS.length;
  const perThread = Math.floor((count * 0.17) | 0);
  const perHead = Math.floor((count * 0.028) | 0);
  const used = n * (perThread + perHead);
  const nDust = count - used;

  // Fixed per particle: where along its thread it sits (0 = head, 1 = anchor) and a hair of jitter.
  const along = new Float32Array(n * perThread);
  const jit = new Float32Array(n * (perThread + perHead) * 3);
  for (let i = 0; i < along.length; i += 1) along[i] = Math.pow(r(), 0.85);
  for (let i = 0; i < jit.length; i += 1) jit[i] = gauss(r);
  const dust = new Float32Array(nDust * 3);
  for (let i = 0; i < nDust; i += 1) {
    const [x, y, z] = onSphere(r, 2.7 + r() * 0.9);
    dust.set([x * 0.85, y, z * 0.5], i * 3);
  }
  const marks: Marker[] = AGENT_THREADS.map(() => [0, 0, 0]);

  /** A point `s` up the axis, on the thread's helix. */
  const onThread = (s: number, phase: number, out: Marker) => {
    const theta = phase - s * AGENT_WIND;
    const c = Math.cos(theta) * AGENT_RADIUS;
    out[0] = ax * s + ay * c;
    out[1] = ay * s - ax * c;
    out[2] = Math.sin(theta) * AGENT_RADIUS;
    return out;
  };
  const p: Marker = [0, 0, 0];

  return (pos, col, at) => {
    const t = at < 0 ? 0 : at > 1 ? 1 : at;
    let o = 0;
    let j = 0;
    AGENT_THREADS.forEach(([anchor, len0, len1, phase, color], i) => {
      const head = anchor - (len0 + (len1 - len0) * t);
      // The thread: from the head back up to the anchor, thin, fading as it goes.
      for (let k = 0; k < perThread; k += 1) {
        const u = along[i * perThread + k];
        onThread(head + (anchor - head) * u, phase, p);
        const glow = 1 - u;
        const c = mix(mix(DEEP, color, 0.35), mix(color, WHITE, 0.35), glow * glow);
        pos[o] = p[0] + jit[j] * 0.006;
        pos[o + 1] = p[1] + jit[j + 1] * 0.006;
        pos[o + 2] = p[2] + jit[j + 2] * 0.006;
        col[o] = c[0];
        col[o + 1] = c[1];
        col[o + 2] = c[2];
        o += 3;
        j += 3;
      }
      // The head: a bright core in a soft glow.
      onThread(head, phase, marks[i]);
      for (let k = 0; k < perHead; k += 1) {
        const core = k < perHead * 0.45;
        const size = core ? 0.022 : 0.06;
        const c = core ? mix(color, WHITE, 0.75) : mix(color, WHITE, 0.2);
        pos[o] = marks[i][0] + jit[j] * size;
        pos[o + 1] = marks[i][1] + jit[j + 1] * size;
        pos[o + 2] = marks[i][2] + jit[j + 2] * size;
        col[o] = c[0];
        col[o + 1] = c[1];
        col[o + 2] = c[2];
        o += 3;
        j += 3;
      }
    });
    for (let i = 0; i < nDust; i += 1) {
      pos[o] = dust[i * 3];
      pos[o + 1] = dust[i * 3 + 1];
      pos[o + 2] = dust[i * 3 + 2];
      col[o] = MIST[0] * 0.6;
      col[o + 1] = MIST[1] * 0.6;
      col[o + 2] = MIST[2] * 0.6;
      o += 3;
    }
    return marks;
  };
}

/** The agents as a still: partway down, as reduced motion shows them. */
function agents(count: number): Cloud {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  agentsAnimator(count)(pos, col, 0.45, 1);
  return { pos, col };
}

/** The staircase climb as a still: its first frame. It comes alive with Pose.animate. */
function ascent(count: number): Cloud {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  ascentAnimator(count)(pos, col, 0, 0);
  return { pos, col };
}

const BUILDERS: Record<ShapeName, (count: number) => Cloud> = {
  dust,
  logo,
  chip,
  engineer,
  agents,
  ring,
  climb,
  code,
  grid,
  wave,
  chat,
  plane,
  bars,
  gamepad,
  scatter,
  halo,
  ascent,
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
