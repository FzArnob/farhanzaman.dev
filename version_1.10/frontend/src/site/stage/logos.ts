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
    color: '#5a4fb0',
    draw: (ctx) => {
      // an isometric cube frame: three faces, each with a square window, in
      // gold-to-teal light on top and right and deep indigo on the left
      const a = 92;
      const h = a * Math.cos(Math.PI / 6);
      const T: [number, number] = [C, C - a];
      const UL: [number, number] = [C - h, C - a / 2];
      const UR: [number, number] = [C + h, C - a / 2];
      const M: [number, number] = [C, C];
      const LL: [number, number] = [C - h, C + a / 2];
      const LR: [number, number] = [C + h, C + a / 2];
      const B: [number, number] = [C, C + a];
      const shrink = (face: [number, number][], k: number): [number, number][] => {
        const cx = face.reduce((sum, p) => sum + p[0], 0) / face.length;
        const cy = face.reduce((sum, p) => sum + p[1], 0) / face.length;
        return face.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
      };
      const fill = (pts: [number, number][], style: string | CanvasGradient) => {
        ctx.fillStyle = style;
        line(ctx, pts, true);
        ctx.fill();
      };
      const grad = (x0: number, y0: number, x1: number, y1: number, from: string, to: string) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, from);
        g.addColorStop(1, to);
        return g;
      };
      const top: [number, number][] = [T, UR, M, UL];
      const left: [number, number][] = [UL, M, B, LL];
      const right: [number, number][] = [M, UR, LR, B];
      fill(top, grad(UL[0], 0, UR[0], 0, '#e0b964', '#79c9bf'));
      fill(left, grad(0, UL[1], 0, B[1], '#2a2350', '#1f1a3d'));
      fill(right, grad(0, UR[1], 0, B[1], '#48c8d8', '#d8ad55'));
      fill(shrink(top, 0.46), '#ad6d3b');
      fill(shrink(left, 0.46), grad(0, C - 10, 0, C + 70, '#5cc6d2', '#d6b05c'));
      fill(shrink(right, 0.46), '#231c43');
      // thin gaps along every edge, so the frame's beams read in particles
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      pen(ctx, '#000', 4);
      [top, left, right, shrink(top, 0.46), shrink(left, 0.46), shrink(right, 0.46)].forEach((face) => {
        line(ctx, face, true);
        ctx.stroke();
      });
      ctx.restore();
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
    color: '#f5b42a',
    draw: (ctx) => {
      // AI Ink Studio's mark: a fat yellow brush stroke arching up and down to
      // a fine point, where a pen nib touches it. (Its app tile is dark, so on
      // this dark page it is left out and the stroke and nib fill the box.)
      // Drawn in the source picture's coordinates, centred and enlarged.
      ctx.save();
      ctx.translate(C, C);
      ctx.scale(1.45, 1.45);
      ctx.translate(-137, -118);
      const ink = ctx.createLinearGradient(66, 70, 165, 150);
      ink.addColorStop(0, '#ffcd3c');
      ink.addColorStop(1, '#f2a21e');
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(66, 170);
      ctx.quadraticCurveTo(80, 100, 112, 76);
      ctx.quadraticCurveTo(132, 62, 146, 84);
      ctx.quadraticCurveTo(156, 108, 164, 147);
      ctx.lineTo(160, 149);
      ctx.quadraticCurveTo(146, 116, 132, 104);
      ctx.quadraticCurveTo(118, 94, 106, 112);
      ctx.quadraticCurveTo(96, 132, 96, 172);
      ctx.closePath();
      ctx.fill();
      // the nib, tip on the stroke's end
      ctx.fillStyle = '#f3f3f3';
      line(ctx, [[162, 150], [169, 120], [205, 99], [192, 136]], true);
      ctx.fill();
      // its slit and ink hole, cut through
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      pen(ctx, '#000', 3);
      line(ctx, [[163, 148], [178, 128]]);
      ctx.stroke();
      dot(ctx, 180, 126, 4.5, '#000');
      ctx.restore();
      ctx.restore();
    },
  },
  syncbot: {
    color: '#00d3b4',
    draw: (ctx) => {
      // SyncBot itself, as in BotMark (styles/agent.css): drawn in its own
      // units (16 x 19.5, 1 unit = 10 of its picture's pixels), fitted to the box.
      ctx.save();
      ctx.translate(38, 20);
      ctx.scale(10.26, 10.26);
      const ink = '#e9edf3';
      const block = (color: string, x: number, y: number, w: number, h: number, r = 0) => {
        ctx.fillStyle = color;
        rr(ctx, x, y, w, h, r);
        ctx.fill();
      };
      block(ink, 6.6, 0, 2.7, 2.4, 0.5); // antenna
      block(ink, 0, 2, 15.8, 12.2, 3); // head
      block('#00d3b4', 2, 4, 11.8, 8.2, 1.3); // the screen's glow
      // the screen itself, cut out so it stays dark
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      block('#000', 4, 4, 9.8, 7.5, 1);
      ctx.restore();
      block('#00d3b4', 5.8, 5.3, 2, 4.2, 1); // eyes
      block('#00d3b4', 10.5, 5.3, 2, 4.2, 1);
      block(ink, 4.3, 14, 7.2, 3); // body
      block(ink, 4.6, 16, 2.5, 3.5, 0.4); // legs
      block(ink, 8.8, 16, 2.5, 3.5, 0.4);
      block('#fd2155', 1.1, 15, 2.7, 3.8, 0.4); // arms, the right one raised in a wave
      ctx.translate(12.1, 16.1);
      ctx.rotate(-0.55);
      block('#fd2155', 0, -1.1, 3.9, 2.2, 0.4);
      ctx.restore();
    },
  },
  adit: {
    color: '#1fb5f0',
    draw: (ctx) => {
      // Adit's mark: a thick triangular frame, and inside it, clear of it, a
      // bold A with a notch between its legs.
      // Drawn in the source picture's coordinates (about 265 x 240), fitted to the box.
      ctx.save();
      ctx.translate(20, 29.5);
      ctx.scale(0.755, 0.755);
      ctx.translate(-20, -25);
      ctx.fillStyle = '#1fb5f0';
      ctx.beginPath();
      ctx.moveTo(150, 25);
      ctx.lineTo(285, 265);
      ctx.lineTo(20, 265);
      ctx.closePath();
      ctx.moveTo(150, 80);
      ctx.lineTo(62, 240);
      ctx.lineTo(240, 240);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.beginPath();
      ctx.moveTo(150, 112);
      ctx.lineTo(212, 230);
      ctx.lineTo(88, 230);
      ctx.closePath();
      ctx.moveTo(150, 168);
      ctx.lineTo(120, 230);
      ctx.lineTo(180, 230);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.restore();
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
    color: '#ff5a5f',
    draw: (ctx) => {
      // CuteMute's mark: a red rounded tile with a dark red rim, a white
      // microphone, and a white slash rimmed in dark red across it.
      // Drawn in the source picture's coordinates (512 x 512), fitted to the box.
      ctx.save();
      ctx.translate(20, 20);
      ctx.scale(0.39, 0.39);
      ctx.fillStyle = '#ff5a5f';
      rr(ctx, 12, 12, 488, 488, 110);
      ctx.fill();
      pen(ctx, '#d42a35', 22);
      rr(ctx, 12, 12, 488, 488, 110);
      ctx.stroke();
      const mic = (grow: number) => {
        rr(ctx, 200 - grow, 58 - grow, 112 + grow * 2, 250 + grow * 2, 56 + grow);
        ctx.fill();
        ctx.lineWidth = 40 + grow * 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(256, 222, 100, 0.05 * Math.PI, 0.95 * Math.PI);
        ctx.stroke();
        rr(ctx, 233 - grow, 300 - grow, 46 + grow * 2, 120 + grow * 2, 23 + grow);
        ctx.fill();
      };
      const slash = (width: number) => {
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        line(ctx, [[72, 402], [442, 100]]);
        ctx.stroke();
      };
      // A thin gap round the microphone and the slash, so each reads on its own.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = ctx.strokeStyle = '#000';
      mic(9);
      slash(134);
      ctx.restore();
      ctx.fillStyle = ctx.strokeStyle = '#ffffff';
      mic(0);
      ctx.strokeStyle = '#d42a35';
      slash(112);
      ctx.strokeStyle = '#ffffff';
      slash(54);
      ctx.restore();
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
    color: '#6f9be0',
    draw: (ctx) => {
      // investor relations: a microphone (the meetings it listens to) beside a
      // zigzag line rising to a big arrowhead (the numbers going up).
      // Drawn in the source picture's coordinates (about 270 x 140), fitted to the box.
      ctx.save();
      ctx.translate(20, 68);
      ctx.scale(0.74, 0.74);
      ctx.translate(-20, -45);
      ctx.strokeStyle = '#6f9be0';
      ctx.lineWidth = 24;
      ctx.lineJoin = 'miter';
      ctx.lineCap = 'butt';
      line(ctx, [[30, 185], [95, 125], [130, 155], [175, 100], [205, 140], [262, 80]]);
      ctx.stroke();
      ctx.fillStyle = '#6f9be0';
      line(ctx, [[222, 48], [292, 48], [292, 118]], true);
      ctx.fill();
      // the microphone
      ctx.fillStyle = '#cfe0ff';
      rr(ctx, 33, 50, 24, 50, 12);
      ctx.fill();
      pen(ctx, '#cfe0ff', 6);
      ctx.beginPath();
      ctx.arc(45, 86, 21, 0, Math.PI);
      ctx.stroke();
      line(ctx, [[45, 107], [45, 122]]);
      ctx.stroke();
      line(ctx, [[32, 123], [58, 123]]);
      ctx.stroke();
      ctx.restore();
    },
  },
  'pocketalk-ventana': {
    color: '#f5a10b',
    draw: (ctx) => {
      // Pocketalk's mark: a white disc with two orange triangles, like a pair of eyes
      dot(ctx, C, C, 95, '#e2e2e2');
      const eyes: [number, number][][] = [
        [[63, 128], [96, 90], [119, 163]],
        [[157, 85], [191, 113], [131, 134]],
      ];
      // A thin gap round each triangle gives it an outline of its own, so its
      // edges gather particles and read clearly against the disc.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      pen(ctx, '#000', 10);
      eyes.forEach((eye) => {
        line(ctx, eye, true);
        ctx.stroke();
      });
      ctx.restore();
      ctx.fillStyle = '#ffab1a';
      eyes.forEach((eye) => {
        line(ctx, eye, true);
        ctx.fill();
      });
    },
  },
  'data-integration-platform': {
    color: '#bdb6f2',
    draw: (ctx) => {
      // four coloured arcs fanning out of a silver capsule with a gold stripe
      ctx.save();
      ctx.translate(C, C);
      ctx.scale(1.3, 1.3);
      ctx.translate(-121, -110);
      ctx.lineCap = 'butt';
      ctx.lineWidth = 10;
      const arc = (color: string, from: [number, number], via: [number, number], to: [number, number]) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(...from);
        ctx.quadraticCurveTo(...via, ...to);
        ctx.stroke();
      };
      arc('#e2582f', [56, 74], [88, 30], [121, 70]); // orange, top left
      arc('#bdb6f2', [124, 70], [155, 35], [186, 72]); // lavender, top right
      arc('#4f86e6', [121, 82], [84, 84], [80, 126]); // blue, falling left
      arc('#b2ecb2', [130, 82], [166, 84], [168, 126]); // green, falling right
      // the capsule: brushed silver, lighter in its lower half
      const silver = ctx.createLinearGradient(105, 0, 143, 0);
      silver.addColorStop(0, '#5f6066');
      silver.addColorStop(0.4, '#a9abb1');
      silver.addColorStop(0.62, '#c9cbcf');
      silver.addColorStop(1, '#66676d');
      ctx.fillStyle = silver;
      rr(ctx, 105, 89, 38, 91, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      rr(ctx, 109, 142, 30, 34, 9);
      ctx.fill();
      // the gold stripe down its upper half
      const gold = ctx.createLinearGradient(0, 82, 0, 139);
      gold.addColorStop(0, '#f6bd0c');
      gold.addColorStop(1, '#c68a1c');
      ctx.fillStyle = gold;
      ctx.fillRect(117, 82, 11, 57);
      ctx.restore();
    },
  },
  'patent-cost-system': {
    color: '#c3c9d2',
    draw: (ctx) => {
      // the copyright mark in brushed silver: a ring, and a bold C open to the right
      const silver = ctx.createLinearGradient(30, 30, 210, 210);
      silver.addColorStop(0, '#f5f7fa');
      silver.addColorStop(0.3, '#b4bcc6');
      silver.addColorStop(0.5, '#eef1f4');
      silver.addColorStop(0.75, '#959fab');
      silver.addColorStop(1, '#dde2e8');
      ctx.strokeStyle = silver;
      ctx.lineCap = 'butt';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.arc(C, C, 90, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(C, C, 45, Math.PI * 0.23, Math.PI * 1.77);
      ctx.stroke();
      // the bevel's bright edge on both
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(C, C, 85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(C, C, 54, Math.PI * 0.26, Math.PI * 1.74);
      ctx.stroke();
    },
  },
  clothelo: {
    color: '#b98a42',
    draw: (ctx) => {
      // Clothelo's mark: a folded garment in two halves, light beige and
      // golden brown, with a thread drawn across from a needle's eye.
      // Drawn in the source picture's coordinates (about 170 x 120), fitted to the box.
      ctx.save();
      ctx.translate(20, 49.5);
      ctx.scale(1.176, 1.176);
      ctx.translate(-30, -30);
      const piece = (color: string, pts: [number, number][]) => {
        ctx.fillStyle = color;
        line(ctx, pts, true);
        ctx.fill();
      };
      piece('#b39b6c', [[36, 62], [52, 50], [70, 92], [42, 120]]); // left side panel
      piece('#cdb88b', [[52, 50], [104, 32], [118, 42], [92, 90], [86, 147], [70, 92]]); // left half
      piece('#b98a42', [[126, 32], [180, 52], [163, 96], [128, 148], [96, 94]]); // right half
      piece('#a57631', [[180, 52], [198, 98], [180, 122], [163, 96]]); // right side panel
      pen(ctx, '#fbf6ec', 4.5);
      line(ctx, [[98, 93], [152, 93]]);
      ctx.stroke();
      dot(ctx, 98, 93, 6.5, '#fbf6ec');
      ctx.restore();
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
  tribel: { color: '#2b85cf', image: 'https://live.staticflickr.com/65535/53020285535_915ef0dc8d.jpg' },
  'simba-csa': { color: '#f0a020', image: 'https://live.staticflickr.com/65535/53012612530_3747ce77e1.jpg' },
  covidease: { color: '#e04050', image: 'https://live.staticflickr.com/65535/53012710548_c1b97d9f48.jpg' },
  'c-academy-tms': { color: '#1e7fd6', image: 'https://live.staticflickr.com/65535/53324609719_205bc13f8b_w.jpg' },
  examiner: {
    color: '#7dd3fc',
    draw: (ctx) => {
      // Line art, nothing filled: a big cube (a hexagon with its three seams)
      // in sky blue, and inside it a ring linking three small cubes, in white.
      const hex = (cx: number, cy: number, r: number) =>
        Array.from({ length: 6 }, (_, i) => {
          const a = ((-90 + 60 * i) * Math.PI) / 180;
          return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
        });
      // Corners in order: top, upper right, lower right, bottom, lower left, upper left.
      const R = 96;
      const outer = hex(C, C, R);
      const ring = hex(C, C, R * 0.48);
      pen(ctx, '#7dd3fc', 7);
      line(ctx, outer, true);
      ctx.stroke();
      pen(ctx, '#7dd3fc', 6);
      for (const i of [5, 1, 3]) {
        line(ctx, [outer[i], ring[i]]);
        ctx.stroke();
      }
      pen(ctx, '#e8f6ff', 5);
      line(ctx, ring, true);
      ctx.stroke();
      // The small cubes sit on the ring's top and lower corners; the ring stops at their edges.
      const cubes = [ring[0], ring[2], ring[4]];
      const r = R * 0.22;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (const [x, y] of cubes) {
        line(ctx, hex(x, y, r + 4), true);
        ctx.fill();
      }
      ctx.restore();
      pen(ctx, '#e8f6ff', 4.5);
      for (const [x, y] of cubes) {
        const k = hex(x, y, r);
        line(ctx, k, true);
        ctx.stroke();
        // The top face: from the middle to the upper corners, and down to the bottom one.
        line(ctx, [k[5], [x, y], k[1]]);
        ctx.stroke();
        line(ctx, [[x, y], k[3]]);
        ctx.stroke();
      }
    },
  },
  'qr-queen': {
    color: '#7dd3fc',
    draw: (ctx) => {
      // Line art, nothing filled: the rounded QR tile and its crown in sky
      // blue; the three finder squares and a few QR strokes in white.
      const at = (u: number) => 24 + u * 192; // a point on the tile, 0..1 across it
      pen(ctx, '#7dd3fc', 7);
      rr(ctx, at(0), at(0), 192, 192, 26);
      ctx.stroke();
      // Finder squares in three corners, each with a dot in the middle.
      pen(ctx, '#e8f6ff', 5.5);
      for (const [u, v] of [
        [0.1, 0.1],
        [0.7, 0.1],
        [0.1, 0.7],
      ]) {
        rr(ctx, at(u), at(v), 38, 38, 10);
        ctx.stroke();
        dot(ctx, at(u) + 19, at(v) + 19, 5.5, '#e8f6ff');
      }
      // A few rounded QR strokes, kept clear of the crown.
      pen(ctx, '#e8f6ff', 5);
      line(ctx, [
        [at(0.12), at(0.43)],
        [at(0.12), at(0.56)],
        [at(0.22), at(0.56)],
      ]);
      ctx.stroke();
      line(ctx, [
        [at(0.84), at(0.47)],
        [at(0.9), at(0.47)],
        [at(0.9), at(0.58)],
      ]);
      ctx.stroke();
      line(ctx, [
        [at(0.4), at(0.81)],
        [at(0.55), at(0.81)],
        [at(0.55), at(0.9)],
      ]);
      ctx.stroke();
      line(ctx, [
        [at(0.9), at(0.72)],
        [at(0.9), at(0.9)],
        [at(0.72), at(0.9)],
      ]);
      ctx.stroke();
      dot(ctx, at(0.75), at(0.78), 4.5, '#e8f6ff');
      // The crown: three points with a ball on each, and a band under it.
      pen(ctx, '#7dd3fc', 6);
      line(
        ctx,
        [
          [at(0.36), at(0.63)],
          [at(0.27), at(0.45)],
          [at(0.42), at(0.54)],
          [at(0.5), at(0.36)],
          [at(0.58), at(0.54)],
          [at(0.73), at(0.45)],
          [at(0.64), at(0.63)],
        ],
        true
      );
      ctx.stroke();
      for (const [u, v] of [
        [0.27, 0.45],
        [0.5, 0.36],
        [0.73, 0.45],
      ]) {
        ctx.beginPath();
        ctx.arc(at(u), at(v) - 7, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      rr(ctx, at(0.34), at(0.67), at(0.66) - at(0.34), 11, 5.5);
      ctx.stroke();
    },
  },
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
