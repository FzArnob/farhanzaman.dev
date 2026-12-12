/**
 * The Anime look's background: a Japanese landscape drawn flat in the look's
 * colours (warm black, yellow, red, orange), in layers that move at their own
 * depth as the page scrolls. Scrolling is evening falling: the sun sets into the
 * water behind the peak, the light goes and the stars come out, and the autumn
 * branch lifts away, while a festival lantern hanging in the top right (top left
 * on a phone) glows brighter. 未来を創る ("creating the future") and its seal
 * stand beside the lantern.
 *
 * Shapes are shaded (a lit side and a shade side) but never outlined.
 *
 * The branch's leaves (red, orange and yellow) are the shape the site's
 * particles take in this look (stage/Stage.ts, uLeaf), and the same that fall
 * across the scene: one leaf throughout.
 *
 * On every page but the home page the scene is night (`is-night`): the sun, the
 * branch, the peak, the torii and the falling leaves fade out, leaving dark hills,
 * still water and stars, so the shapes the particles draw there stand out clearly.
 *
 * Everything is drawn here (no images). One CSS variable, --p (how far down the
 * page, 0 to 1), drives every layer, set at most once a frame; with reduced
 * motion the scene stands still. Shown only in the Anime look (App.tsx).
 */

import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/** A small deterministic random, so everything sits the same on every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const rand = seeded(1110);
const STARS = Array.from({ length: 46 }, () => ({
  x: rand() * 1600,
  y: rand() * 380,
  r: 0.6 + rand() * 1.4,
  o: 0.35 + rand() * 0.6,
}));
/**
 * A rippling line on the water from (x, y), w long: smooth crests and troughs of height
 * amp, about one every `period`; a negative amp starts with a trough.
 */
function wave(x: number, y: number, w: number, amp: number, period: number) {
  const halves = Math.max(2, Math.round((w / period) * 2));
  const step = w / halves;
  let d = `M${x.toFixed(1)} ${y.toFixed(1)} Q${(x + step / 2).toFixed(1)} ${(y - amp).toFixed(1)} ${(x + step).toFixed(1)} ${y.toFixed(1)}`;
  for (let i = 2; i <= halves; i++)
    d += ` T${(x + step * i).toFixed(1)} ${y.toFixed(1)}`;
  return d;
}

/**
 * The sun's reflection: thin broken ripples of light on the water, widest near the shore
 * and narrowing and fading as they come forward, as a low sun lies on moving water.
 */
const GLINTS = (() => {
  const r = seeded(909);
  const out: {
    d: string;
    h: number;
    color: string;
    o: number;
    shimmer: boolean;
  }[] = [];
  const colors = ["#ff3b30", "#ff5a1f", "#ff7a1a", "#ffb81c", "#ffcc1a"];
  for (let row = 0; row < 18; row++) {
    const y = 731 + row * 6.2 + row * row * 0.12;
    const span = 200 * (1 - row / 22);
    // each line broken into a few dashes of light
    let x = 1240 - span / 2 + r() * 10;
    while (x < 1240 + span / 2) {
      const w = 6 + r() * (span / 5);
      if (r() < 0.78) {
        const near = 1 - Math.abs(x + w / 2 - 1240) / (span / 2 + 1);
        // nearer the viewer the ripples are taller and longer
        const amp = (0.7 + row * 0.07 + r() * 0.6) * (r() < 0.5 ? 1 : -1);
        out.push({
          d: wave(
            x,
            y + (r() - 0.5) * 1.5,
            Math.min(w, 1240 + span / 2 - x),
            amp,
            10 + row * 0.6 + r() * 4,
          ),
          h: row < 6 ? 1.6 : 1.2,
          color:
            colors[Math.min(colors.length - 1, Math.floor(r() * 2 + near * 3))],
          o: (0.75 - row * 0.035) * (0.55 + near * 0.45),
          shimmer: r() < 0.35,
        });
      }
      x += w + 3 + r() * 12;
    }
  }
  return out;
})();

/** The leaves' colours: red, orange and yellow, as in the particles. */
const LEAF_COLORS = [
  "#ff3b30",
  "#e8322a",
  "#ff5a1f",
  "#ff7a1a",
  "#ff9a1c",
  "#ffb81c",
  "#ffcc1a",
  "#ffe066",
];
/** What falls: leaves from the branch. */
const FALLING = Array.from({ length: 20 }, () => ({
  left: 40 + rand() * 60,
  delay: -rand() * 20,
  duration: 13 + rand() * 11,
  flutter: 1.6 + rand() * 2.2,
  size: 9 + rand() * 8,
  drift: (rand() - 0.5) * 30,
  color: LEAF_COLORS[Math.floor(rand() * LEAF_COLORS.length)],
}));

/** A small leaf pointing up from (0, 0), length l: two arcs meeting in points. */
const leaf = (l: number) =>
  `M0 0 C${0.34 * l} ${-0.28 * l} ${0.3 * l} ${-0.74 * l} 0 ${-l} C${-0.3 * l} ${-0.74 * l} ${-0.34 * l} ${-0.28 * l} 0 0 Z`;

/** Its right half, a shade darker, so the leaf folds along its midrib. */
const leafHalf = (l: number) =>
  `M0 0 C${0.34 * l} ${-0.28 * l} ${0.3 * l} ${-0.74 * l} 0 ${-l} Z`;

/** Points of a ridge line, smoothed into a filled hill down to `bottom`. */
function ridge(points: [number, number][], bottom: number) {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += ` Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const last = points[points.length - 1];
  return `${d} L${last[0]} ${last[1]} L${last[0]} ${bottom} L${points[0][0]} ${bottom} Z`;
}

const MID: [number, number][] = [
  [0, 690],
  [200, 664],
  [380, 648],
  [560, 666],
  [720, 640],
  [880, 662],
  [1000, 658],
  [1160, 694],
];
/** The same ridge, `dy` lower: the edges of its bands of light and shade. */
const lower = (dy: number) =>
  MID.map(([x, y]) => [x, y + dy] as [number, number]);

/**
 * The autumn branch, grown like a real one: a limb from the corner that forks again
 * and again into finer, drooping twigs, each drawn as a tapering shape with light
 * along its upper side. The leaves gather in clumps at the twigs' ends and along
 * the fine twigs, darker underneath and brighter on top, as foliage catches the light.
 */
const LEAF_SHADE = ["#8f1d14", "#a8261a", "#b8401a", "#a84a12"];
const LEAF_MID = ["#ff3b30", "#e8322a", "#ff5a1f", "#ff7a1a", "#ff9a1c"];
const LEAF_LIGHT = ["#ffb81c", "#ffcc1a", "#ffe066", "#ffd84a"];

interface Twig {
  /** The outline of the tapering limb, and of the lit strip along its top. */
  body: string;
  light: string;
  /** Round ends, so limbs join smoothly: [x, y, radius] at each end. */
  joints: [number, number, number][];
  /** Its width where it starts: finer twigs are drawn first, under the limbs they grow from. */
  width: number;
}
interface FoliageLeaf {
  x: number;
  y: number;
  l: number;
  turn: number;
  color: string;
  /** 0 in shade (drawn behind the limbs), 1 mid, 2 in the light. */
  tone: 0 | 1 | 2;
}

const BRANCH = (() => {
  const r = seeded(4242);
  const wave = seeded(31);
  const twigs: Twig[] = [];
  const leaves: FoliageLeaf[] = [];
  const pick = (list: string[]) => list[Math.floor(r() * list.length)];
  const rad = (deg: number) => (deg * Math.PI) / 180;

  const addLeaf = (x: number, y: number, l: number, tone: 0 | 1 | 2) =>
    // none up behind the nav
    y > 22 &&
    leaves.push({
      x,
      y,
      l,
      turn: r() * 360,
      color: pick(tone === 0 ? LEAF_SHADE : tone === 1 ? LEAF_MID : LEAF_LIGHT),
      tone,
    });

  /** A clump of leaves round a twig's end: the lower part in shade, the top in the light. */
  const clump = (cx: number, cy: number, size: number) => {
    const count = Math.round(size * 1.4);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * size;
      const x = cx + Math.cos(a) * d * 1.25;
      const y = cy + Math.sin(a) * d * 0.8 + size * 0.15;
      const height = (y - (cy - size)) / (size * 2);
      const tone = height > 0.62 ? 0 : height > 0.3 ? 1 : 2;
      addLeaf(x, y, 7 + r() * 5, tone);
    }
  };

  /** The outline of a limb along `pts`, tapering from w0 to w1, and its lit strip. */
  /** A smooth curve through points (each corner rounded through the midpoints), no straight runs. */
  const smooth = (points: [number, number][], move = true) => {
    const f = ([x, y]: [number, number]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    let d = `${move ? "M" : "L"}${f(points[0])}`;
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i];
      const [nx, ny] = points[i + 1];
      d += ` Q${f([x, y])} ${f([(x + nx) / 2, (y + ny) / 2])}`;
    }
    return `${d} L${f(points[points.length - 1])}`;
  };

  /** The outline of a limb along `pts`, tapering from w0 to w1, and its lit strip, all in curves. */
  const shape = (pts: [number, number][], w0: number, w1: number): Twig => {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    const lightA: [number, number][] = [];
    const lightB: [number, number][] = [];
    // its own random, so the light's wave never changes how the branch grows
    const phase = wave() * 6;
    pts.forEach(([x, y], i) => {
      const [px, py] = pts[Math.max(0, i - 1)];
      const [nx, ny] = pts[Math.min(pts.length - 1, i + 1)];
      let ux = -(ny - py);
      let uy = nx - px;
      const len = Math.hypot(ux, uy) || 1;
      ux /= len;
      uy /= len;
      if (uy > 0) {
        ux = -ux;
        uy = -uy;
      }
      const w = (w0 + ((w1 - w0) * i) / (pts.length - 1)) / 2;
      left.push([x + ux * w, y + uy * w]);
      right.push([x - ux * w, y - uy * w]);
      // the lit strip flows along the limb like light on water: it swells and narrows
      // gently, and fades in and out at the ends, never a hard edge
      const fade = Math.sqrt(Math.sin((Math.PI * i) / (pts.length - 1)));
      const swell = 0.7 + 0.3 * Math.sin(i * 0.9 + phase);
      const outer = 0.22 + 0.6 * fade * swell;
      const inner = 0.22 + 0.1 * Math.sin(i * 0.7 + phase * 1.7) * fade;
      lightA.push([x + ux * w * outer, y + uy * w * outer]);
      lightB.push([x + ux * w * inner, y + uy * w * inner]);
    });
    const [sx, sy] = pts[0];
    const [ex, ey] = pts[pts.length - 1];
    return {
      body: `${smooth(left)} ${smooth(right.reverse(), false)} Z`,
      light: `${smooth(lightA)} ${smooth(lightB.reverse(), false)} Z`,
      joints: [
        [sx, sy, w0 / 2],
        [ex, ey, w1 / 2],
      ],
      width: w0,
    };
  };

  const grow = (
    x: number,
    y: number,
    dir: number,
    len: number,
    w: number,
    depth: number,
  ) => {
    const steps = Math.max(3, Math.round(len / 12));
    const pts: [number, number][] = [[x, y]];
    const dirs = [dir];
    let a = dir;
    let cx = x;
    let cy = y;
    for (let i = 1; i <= steps; i++) {
      a += (r() - 0.5) * 16;
      // the weight of the leaves bends the finer twigs a little towards the ground
      a += (90 - a) * (0.004 + depth * 0.012);
      // and it keeps between the nav above and the landscape below
      if (cy > 190) a += (a > 90 ? 1 : -1) * 6;
      if (cy < 64) a += (a > 90 && a < 270 ? -1 : 1) * 10;
      if (cx < 1060) a += (a > 180 ? 1 : -1) * 6;
      cx += (Math.cos(rad(a)) * len) / steps;
      cy += (Math.sin(rad(a)) * len) / steps;
      pts.push([cx, cy]);
      dirs.push(a);
    }
    const wEnd = Math.max(0.8, w * 0.55);
    twigs.push(shape(pts, w, wEnd));

    if (depth >= 3) {
      clump(cx, cy, 14 + r() * 10);
      // and a few along the twig
      for (let i = 1; i < pts.length - 1; i++)
        if (r() < 0.7)
          addLeaf(
            pts[i][0] + (r() - 0.5) * 10,
            pts[i][1] + r() * 8,
            7 + r() * 4,
            r() < 0.5 ? 1 : 2,
          );
      return;
    }
    const kids = depth === 0 ? 6 : depth === 1 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const t = 0.2 + ((k + 0.2 + r() * 0.6) / kids) * 0.72;
      const i = Math.min(steps - 1, Math.max(1, Math.round(t * steps)));
      // most forks reach up and out, as a spreading tree's do; some fall away below
      const up = r() < 0.65;
      const turn = up ? 20 + r() * 34 : -(14 + r() * 24);
      const wAt = w + ((wEnd - w) * i) / steps;
      grow(
        pts[i][0],
        pts[i][1],
        dirs[i] + turn,
        len * (0.4 + r() * 0.22),
        wAt * 0.62,
        depth + 1,
      );
    }
    grow(cx, cy, a + (r() - 0.5) * 20, len * 0.62, wEnd, depth + 1);
  };

  grow(1660, 40, 172, 330, 26, 0);
  return {
    twigs: twigs.sort((a, b) => a.width - b.width),
    shade: leaves.filter((leaf) => leaf.tone === 0),
    mid: leaves.filter((leaf) => leaf.tone === 1),
    light: leaves.filter((leaf) => leaf.tone === 2),
  };
})();

/** One leaf of the foliage, folded along its midrib. */
function FoliageLeafShape({ leaf: f }: { leaf: FoliageLeaf }) {
  return (
    <g
      transform={`translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${f.turn.toFixed(0)})`}
    >
      <path d={leaf(f.l)} fill={f.color} />
      <path d={leafHalf(f.l)} fill="#000" opacity="0.18" />
    </g>
  );
}

export function AnimeScene() {
  const root = useRef<HTMLDivElement>(null);
  const night = useLocation().pathname !== "/";

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      element.style.setProperty("--p", "0.12");
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      element.style.setProperty("--p", p.toFixed(4));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const box = {
    viewBox: "0 0 1600 900",
    preserveAspectRatio: "xMaxYMax slice",
  };

  return (
    <div
      ref={root}
      className={night ? "anime-scene is-night" : "anime-scene"}
      aria-hidden="true"
    >
      <div className="as-night" />

      {/* Seigaiha waves, in a band that winds across the sky. */}
      <svg className="as-layer as-waves" {...box}>
        <defs>
          <pattern
            id="as-seigaiha"
            width="44"
            height="22"
            patternUnits="userSpaceOnUse"
          >
            <rect width="44" height="22" fill="#1a0f0c" />
            {[
              [0, 22],
              [44, 22],
              [22, 11],
              [0, 0],
              [44, 0],
            ].map(([cx, cy], i) => (
              <g
                key={i}
                fill="#1a0f0c"
                stroke="#ff3b30"
                strokeWidth="1.1"
                strokeOpacity="0.55"
              >
                {[21, 15.5, 10, 4.5].map((r) => (
                  <circle key={r} cx={cx} cy={cy} r={r} />
                ))}
              </g>
            ))}
          </pattern>
        </defs>
        <path
          d="M640 120 C780 60 930 160 1080 104 S1350 36 1490 92 L1640 70 L1640 196 C1490 222 1350 168 1220 206 S950 250 810 214 S610 196 640 120 Z"
          fill="url(#as-seigaiha)"
          opacity="0.7"
        />
      </svg>

      {/* The sun and its rays. Placed on the screen, not in the landscape, so it is always
          whole; it sets behind the peak into the water as you scroll. */}
      <svg className="as-sun" viewBox="-320 -320 640 640">
        <defs>
          <radialGradient id="as-glow">
            <stop offset="0" stopColor="#ff3b30" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ff3b30" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g className="as-rays" fill="#ffcc1a">
          {Array.from({ length: 18 }, (_, i) => (
            <polygon
              key={i}
              points="0,0 -9,-1100 9,-1100"
              transform={`rotate(${i * 20})`}
            />
          ))}
        </g>
        <circle r="300" fill="url(#as-glow)" />
        <circle r="150" fill="#ff3b30" />
        <circle r="128" fill="#ff5a3c" opacity="0.35" />
        <circle cx="-40" cy="-48" r="70" fill="#ff7a4a" opacity="0.18" />
      </svg>

      {/* Far: hazy mountains, a sunlit ridge, a band of mist, then a nearer ridge in bands of light and shade. */}
      <svg className="as-layer as-far" {...box}>
        <defs>
          <linearGradient id="as-ridge-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4d2119" />
            <stop offset="1" stopColor="#24130e" />
          </linearGradient>
          <linearGradient id="as-ridge-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#331a13" />
            <stop offset="1" stopColor="#180d0a" />
          </linearGradient>
          <linearGradient id="as-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff8a4a" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ff8a4a" stopOpacity="0.13" />
            <stop offset="1" stopColor="#ff8a4a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M380 600 L470 548 L540 572 L640 512 L720 556 L800 528 L880 560 L960 530 L1060 566 L1160 520 L1260 560 L1600 540 L1600 900 L380 900 Z"
          fill="#3a2028"
          opacity="0.55"
        />
        <path
          d="M0 640 C120 600 210 610 320 580 S520 600 640 560 S860 590 980 548 S1220 600 1380 560 S1520 590 1600 570 L1600 900 L0 900 Z"
          fill="url(#as-ridge-back)"
        />
        {/* the sun's light catching the ridge */}
        <path
          d="M0 643 C120 603 210 613 320 583 S520 603 640 563 S860 593 980 551 S1220 603 1380 563 S1520 593 1600 573 L1600 580 C1520 600 1380 570 1380 570 S1220 610 980 558 S640 570 640 570 S520 610 320 590 S120 610 0 650 Z"
          fill="#ff7a4a"
          opacity="0.22"
        />
        <rect x="0" y="590" width="1600" height="90" fill="url(#as-mist)" />
        {/* the sunlit top of the ridge, its body, then the shade at its foot */}
        <path d={ridge(MID, 900)} fill="#4a2418" />
        <path d={ridge(lower(12), 900)} fill="url(#as-ridge-mid)" />
        <path d={ridge(lower(44), 900)} fill="#120a07" opacity="0.55" />
      </svg>

      {/* The snow-capped peak, and a low hill before it. */}
      <svg className="as-layer as-peak" {...box}>
        <defs>
          <linearGradient id="as-fuji" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#36414f" />
            <stop offset="1" stopColor="#151b23" />
          </linearGradient>
          <linearGradient id="as-hill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2e1a12" />
            <stop offset="1" stopColor="#140b08" />
          </linearGradient>
        </defs>
        <path
          d="M1040 720 L1290 470 C1320 450 1350 450 1380 470 L1640 720 Z"
          fill="url(#as-fuji)"
        />
        <path
          d="M1336 456 C1352 454 1366 460 1380 470 L1640 720 L1430 720 C1404 640 1366 540 1336 456 Z"
          fill="#0f141a"
          opacity="0.55"
        />
        <path
          d="M1290 470 L1040 720 L1080 720 L1300 492 Z"
          fill="#5a6a80"
          opacity="0.45"
        />
        {/* gullies down the slopes: lit on the near side, in shade on the far */}
        <g
          stroke="#6a7a90"
          strokeOpacity="0.3"
          strokeWidth="1.4"
          fill="none"
          strokeLinecap="round"
        >
          <path d="M1300 512 C1270 560 1240 610 1200 660" />
          <path d="M1322 520 C1310 580 1296 630 1280 690" />
          <path d="M1270 520 C1236 556 1190 600 1140 640" />
        </g>
        <g
          stroke="#0b0f14"
          strokeOpacity="0.45"
          strokeWidth="1.4"
          fill="none"
          strokeLinecap="round"
        >
          <path d="M1370 522 C1390 580 1420 630 1460 690" />
          <path d="M1396 512 C1440 560 1490 610 1550 660" />
        </g>
        {/* the sunset's warmth on the far slope */}
        <path
          d="M1380 470 L1640 720 L1610 720 L1380 486 Z"
          fill="#ff3b30"
          opacity="0.22"
        />
        <path
          d="M1290 470 C1320 450 1350 450 1380 470 L1420 512 L1398 504 L1380 522 L1360 502 L1338 526 L1318 500 L1300 518 L1282 498 L1262 508 Z"
          fill="#f4e8d2"
          opacity="0.92"
        />
        <path
          d="M1336 456 C1352 454 1366 460 1380 470 L1420 512 L1398 504 L1380 522 L1360 502 L1346 518 C1346 496 1342 476 1336 456 Z"
          fill="#b9aa9a"
          opacity="0.9"
        />
        <path
          d="M1296 470 C1314 456 1330 452 1340 455 L1336 462 C1322 462 1310 468 1300 476 Z"
          fill="#ffffff"
          opacity="0.8"
        />

        <path
          d="M790 726 C850 700 930 690 1007 690 C1090 690 1160 700 1240 726 Z"
          fill="url(#as-hill)"
        />
        <path
          d="M790 726 C850 700 930 690 1007 690 L1007 700 C930 701 862 710 812 726 Z"
          fill="#4a2418"
        />
        <path
          d="M1007 690 C1090 690 1160 700 1240 726 L1120 726 C1090 710 1050 700 1007 699 Z"
          fill="#000"
          opacity="0.32"
        />
      </svg>

      {/* Still water: the sun's reflection, ripples, and the torii standing in it. */}
      <svg className="as-layer as-water" {...box}>
        <defs>
          <linearGradient id="as-lake" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#24130e" />
            <stop offset="1" stopColor="#0b0806" />
          </linearGradient>
          <linearGradient id="as-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.4" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          {/* shading in hard steps, from the lit face to the shade */}
          <linearGradient id="as-pillar" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ff6a52" />
            <stop offset="0.3" stopColor="#ff6a52" />
            <stop offset="0.3" stopColor="#e8322a" />
            <stop offset="0.72" stopColor="#e8322a" />
            <stop offset="0.72" stopColor="#a01a12" />
            <stop offset="1" stopColor="#a01a12" />
          </linearGradient>
          <linearGradient id="as-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff6a52" />
            <stop offset="0.35" stopColor="#ff6a52" />
            <stop offset="0.35" stopColor="#e8322a" />
            <stop offset="0.75" stopColor="#e8322a" />
            <stop offset="0.75" stopColor="#a01a12" />
            <stop offset="1" stopColor="#a01a12" />
          </linearGradient>
          <mask id="as-reflect">
            <rect
              x="1300"
              y="780"
              width="340"
              height="160"
              fill="url(#as-fade)"
            />
          </mask>
        </defs>
        <rect x="0" y="720" width="1600" height="180" fill="url(#as-lake)" />
        {/* the sun's light on the water */}
        <g className="as-sunlit">
          <g className="as-reflection">
            {GLINTS.map((g, i) => (
              <path
                key={i}
                className={g.shimmer ? "as-glint" : undefined}
                d={g.d}
                fill="none"
                stroke={g.color}
                strokeWidth={g.h}
                strokeLinecap="round"
                opacity={g.o.toFixed(2)}
                style={
                  g.shimmer
                    ? { animationDelay: `${-((i * 0.37) % 3).toFixed(2)}s` }
                    : undefined
                }
              />
            ))}
          </g>
          <g
            fill="none"
            stroke="#ffcc1a"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.35"
          >
            {[
              [1150, 746, 18],
              [1310, 752, 12],
              [1186, 778, 10],
              [1290, 790, 16],
              [1222, 812, 8],
            ].map(([x, y, w], i) => (
              <path key={i} d={wave(x, y, w, i % 2 ? 1 : -1, 9)} />
            ))}
          </g>
        </g>
        {/* long, slow swells across the lake */}
        <g fill="none" stroke="#f4e8d2" strokeWidth="1.2" strokeLinecap="round">
          {[
            [0, 760, 1600, 0.08],
            [120, 800, 1520, 0.07],
            [240, 846, 1440, 0.06],
            [700, 778, 1020, 0.1],
            [880, 826, 1160, 0.08],
            [1380, 812, 1590, 0.1],
          ].map(([x1, y, x2, o], i) => (
            <path
              key={i}
              d={wave(x1, y, x2 - x1, i % 2 ? 1.6 : -1.6, 90 + i * 12)}
              strokeOpacity={o}
            />
          ))}
        </g>
        {/* reeds at the shore */}
        <g stroke="#3a2016" strokeWidth="1.6" strokeLinecap="round" fill="none">
          {[1170, 1176, 1183, 1190, 1196, 1590, 1584, 1578].map((x, i) => (
            <path
              key={i}
              d={`M${x} 726 Q${x + (i % 2 ? 4 : -3)} ${712 - (i % 3) * 6} ${x + (i % 2 ? 6 : -5)} ${700 - (i % 3) * 8}`}
            />
          ))}
        </g>
        <g className="as-torii">
          <g id="as-torii">
            <rect
              x="1398"
              y="604"
              width="15"
              height="176"
              fill="url(#as-pillar)"
            />
            <rect
              x="1527"
              y="604"
              width="15"
              height="176"
              fill="url(#as-pillar)"
            />
            {/* shadows the beams cast down the pillars */}
            <g fill="#000" opacity="0.35">
              <rect x="1398" y="606" width="15" height="9" />
              <rect x="1527" y="606" width="15" height="9" />
              <rect x="1398" y="645" width="15" height="7" />
              <rect x="1527" y="645" width="15" height="7" />
            </g>
            <rect
              x="1364"
              y="634"
              width="212"
              height="11"
              fill="url(#as-beam)"
            />
            <rect x="1364" y="634" width="6" height="11" fill="#9a1a12" />
            <rect x="1570" y="634" width="6" height="11" fill="#9a1a12" />
            <path
              d="M1352 595 Q1470 580 1588 595 L1582 606 Q1470 593 1358 606 Z"
              fill="url(#as-beam)"
            />
            <path
              d="M1342 584 Q1470 564 1598 584 L1592 595 Q1470 579 1348 595 Z"
              fill="#241713"
            />
            <path
              d="M1346 584 Q1470 565 1594 584 L1593 587 Q1470 569 1347 587 Z"
              fill="#5a463a"
            />
            {/* gold fittings at the pillar tops */}
            <rect x="1396" y="606" width="19" height="3.5" fill="#ffcc1a" />
            <rect x="1525" y="606" width="19" height="3.5" fill="#ffcc1a" />
            <rect x="1458" y="604" width="24" height="31" fill="#1b110d" />
            <rect
              x="1461"
              y="607"
              width="18"
              height="25"
              fill="none"
              stroke="#ffcc1a"
              strokeOpacity="0.8"
              strokeWidth="1"
            />
            <text
              x="1470"
              y="625"
              textAnchor="middle"
              fontFamily="'M PLUS Rounded 1c', sans-serif"
              fontWeight="400"
              fontSize="14"
              fill="#ffcc1a"
            >
              神
            </text>
            <rect
              x="1395"
              y="758"
              width="21"
              height="22"
              rx="2"
              fill="#241713"
            />
            <rect
              x="1524"
              y="758"
              width="21"
              height="22"
              rx="2"
              fill="#241713"
            />
            <rect x="1395" y="758" width="7" height="22" fill="#3e2e26" />
            <rect x="1524" y="758" width="7" height="22" fill="#3e2e26" />
          </g>
          <g mask="url(#as-reflect)">
            <use href="#as-torii" transform="translate(0 1560) scale(1 -1)" />
          </g>
        </g>
      </svg>

      {/* Evening: as the sun sets, the whole landscape darkens; the stars come out over it. */}
      <div className="as-dusk" />
      <svg className="as-layer as-stars" {...box}>
        {STARS.map((s, i) => (
          <circle
            key={i}
            cx={s.x}
            cy={s.y}
            r={s.r}
            fill="#fff3d0"
            opacity={s.o}
          />
        ))}
      </svg>

      {/* Readability: the content side of the page stays calm. */}
      <div className="as-scrim" />

      {/* Near: the autumn branch, just under the nav (always in view, never behind the links). */}
      <svg
        className="as-branch"
        viewBox="1000 0 640 300"
        preserveAspectRatio="xMaxYMin meet"
      >
        {/* leaves in shade behind the limbs, then the limbs, then the leaves in the light */}
        {BRANCH.shade.map((f, i) => (
          <FoliageLeafShape key={i} leaf={f} />
        ))}
        {/* finest twigs first, so each limb covers where its twigs grow out of it */}
        {BRANCH.twigs.map((t, i) => (
          <g key={i}>
            <path d={t.body} fill="#2e1911" />
            {t.joints.map(([x, y, r], j) => (
              <circle
                key={j}
                cx={x.toFixed(1)}
                cy={y.toFixed(1)}
                r={r.toFixed(2)}
                fill="#2e1911"
              />
            ))}
            <path d={t.light} fill="#6a4029" />
          </g>
        ))}
        {BRANCH.mid.map((f, i) => (
          <FoliageLeafShape key={i} leaf={f} />
        ))}
        {BRANCH.light.map((f, i) => (
          <FoliageLeafShape key={i} leaf={f} />
        ))}
      </svg>

      {/* Falling: leaves from the branch, the particles' own shape, tumbling as they fall. */}
      <div className="as-petals">
        {FALLING.map((f, i) => (
          <i
            key={i}
            style={{
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              animationDelay: `${f.delay}s`,
              animationDuration: `${f.duration}s`,
              ["--drift" as string]: `${f.drift}vw`,
            }}
          >
            <svg
              viewBox="-10 -10 20 20"
              style={{ animationDuration: `${f.flutter}s` }}
            >
              <g transform="translate(0 9.5)">
                <path d={leaf(19)} fill={f.color} />
                <path d={leafHalf(19)} fill="#000" opacity="0.18" />
              </g>
            </svg>
          </i>
        ))}
      </div>

      {/* A red folding fan in the corner. */}
      <svg className="as-fan" viewBox="0 0 400 400">
        <defs>
          <radialGradient
            id="as-fan-shade"
            cx="20"
            cy="380"
            r="350"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0.2" stopColor="#000" stopOpacity="0.4" />
            <stop offset="0.6" stopColor="#000" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform="translate(20 380)">
          {Array.from({ length: 12 }, (_, i) => {
            const a0 = ((-86 + i * 6.5) * Math.PI) / 180;
            const a1 = ((-86 + (i + 1) * 6.5) * Math.PI) / 180;
            const R = 350;
            const r = 70;
            const d = `M${Math.cos(a0) * r} ${Math.sin(a0) * r} L${Math.cos(a0) * R} ${Math.sin(a0) * R} A${R} ${R} 0 0 1 ${Math.cos(a1) * R} ${Math.sin(a1) * R} L${Math.cos(a1) * r} ${Math.sin(a1) * r} Z`;
            return <path key={i} d={d} fill={i % 2 ? "#d92b21" : "#ff3b30"} />;
          })}
          {/* shade deepening towards the hub, and a lighter band near the edge */}
          <path
            d={`M0 0 L${Math.cos((-86 * Math.PI) / 180) * 350} ${Math.sin((-86 * Math.PI) / 180) * 350} A350 350 0 0 1 ${Math.cos((-8 * Math.PI) / 180) * 350} ${Math.sin((-8 * Math.PI) / 180) * 350} Z`}
            fill="url(#as-fan-shade)"
          />
          <path
            d={`M${Math.cos((-86 * Math.PI) / 180) * 300} ${Math.sin((-86 * Math.PI) / 180) * 300} A300 300 0 0 1 ${Math.cos((-8 * Math.PI) / 180) * 300} ${Math.sin((-8 * Math.PI) / 180) * 300}`}
            fill="none"
            stroke="#fff8ea"
            strokeOpacity="0.22"
            strokeWidth="4"
          />
          <path
            d={`M0 0 L${Math.cos((-86 * Math.PI) / 180) * 70} ${Math.sin((-86 * Math.PI) / 180) * 70} A70 70 0 0 1 ${Math.cos((-8 * Math.PI) / 180) * 70} ${Math.sin((-8 * Math.PI) / 180) * 70} Z`}
            fill="#1b110d"
          />
          <circle r="9" fill="#ffcc1a" />
          <circle cx="-2.5" cy="-2.5" r="3" fill="#fff8ea" opacity="0.6" />
        </g>
      </svg>

      {/* A festival lantern, 祭 ("festival"): it glows brighter as night falls. */}
      <div className="as-lantern">
        <i className="as-lantern-glow" />
        <svg viewBox="0 0 120 220">
          <line
            x1="60"
            y1="0"
            x2="60"
            y2="34"
            stroke="#3a2a20"
            strokeWidth="2"
          />
          <rect x="34" y="32" width="52" height="14" rx="3" fill="#1b110d" />
          <clipPath id="as-lantern-body">
            <ellipse cx="60" cy="112" rx="54" ry="68" />
          </clipPath>
          <ellipse cx="60" cy="112" rx="54" ry="68" fill="#ff3b30" />
          {/* a shade down its right side, deeper at the edge, and a highlight on the left */}
          <g clipPath="url(#as-lantern-body)">
            <ellipse cx="96" cy="112" rx="46" ry="76" fill="#c4241b" />
            <ellipse cx="116" cy="112" rx="34" ry="80" fill="#8a160f" />
          </g>
          <ellipse
            cx="60"
            cy="112"
            rx="54"
            ry="68"
            fill="url(#as-lantern-light)"
          />
          <path
            d="M22 88 Q26 66 42 54"
            stroke="#fff8ea"
            strokeOpacity="0.75"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <g stroke="#b8201a" strokeWidth="1.5" fill="none" opacity="0.75">
            {[62, 82, 102, 122, 142, 162].map((y) => (
              <path
                key={y}
                d={`M${60 - Math.sqrt(Math.max(0, 1 - ((y - 112) / 68) ** 2)) * 54} ${y} Q60 ${y + 6} ${60 + Math.sqrt(Math.max(0, 1 - ((y - 112) / 68) ** 2)) * 54} ${y}`}
              />
            ))}
          </g>
          <text
            x="60"
            y="128"
            textAnchor="middle"
            fontFamily="'M PLUS Rounded 1c', sans-serif"
            fontWeight="400"
            fontSize="44"
            fill="#1b110d"
          >
            祭
          </text>
          <rect x="34" y="176" width="52" height="14" rx="3" fill="#1b110d" />
          <path
            d="M52 190 L50 214 M60 190 L60 218 M68 190 L70 214"
            stroke="#ffcc1a"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <defs>
            <radialGradient id="as-lantern-light" cx="0.4" cy="0.4" r="0.7">
              <stop offset="0" stopColor="#ffe066" stopOpacity="0.85" />
              <stop offset="0.6" stopColor="#ffcc1a" stopOpacity="0.15" />
              <stop offset="1" stopColor="#ffcc1a" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      {/* 未来を創る, "creating the future", with its seal. */}
      <div className="as-words">
        <span className="as-line">未来を創る</span>
        <span className="as-seal">創</span>
      </div>
    </div>
  );
}
