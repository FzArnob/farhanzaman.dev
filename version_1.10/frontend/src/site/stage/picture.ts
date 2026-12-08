/**
 * A picture as a particle cloud: Farhan's portrait on the About page. The
 * image (a transparent PNG) is drawn on a canvas and every particle is placed
 * on one of its inked pixels, in that pixel's own colour, so the cloud is the
 * drawing itself. To read as a clear drawing rather than a haze: no stray
 * dust, a flat sheet with no depth, and the dots on an even grid.
 */

import type { Cloud } from './shapes';

/** Sampling height in pixels: fine enough for strands of hair, light to read. */
const H = 460;
/** The picture's height in world units (the same ±2.3 a logo spans); its drawing may be a little less. */
const SPAN = 4.6;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const cache = new Map<string, Promise<Cloud>>();

export function pictureCloud(src: string, count: number): Promise<Cloud> {
  const key = `${src}:${count}`;
  let pending = cache.get(key);
  if (pending) return pending;
  pending = (async () => {
    const img = await loadImage(src);
    const W = Math.round((img.width / img.height) * H);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;

    const inked = (x: number, y: number) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      return ix >= 0 && iy >= 0 && ix < W && iy < H && data[(iy * W + ix) * 4 + 3] > 140;
    };
    let area = 0;
    for (let p = 0; p < W * H; p += 1) if (data[p * 4 + 3] > 140) area += 1;
    if (!area) throw new Error('empty picture');

    // Dots on an even honeycomb grid, like a halftone print: evenly spaced dots
    // read as a clear drawing, where random ones look like grain. The spacing
    // is found so the inked cells use up the particles about exactly.
    const grid = (step: number) => {
      const points: number[] = [];
      const rowStep = (step * Math.sqrt(3)) / 2;
      for (let row = 0, y = 0; y < H; row += 1, y = row * rowStep) {
        for (let x = row % 2 ? step / 2 : 0; x < W; x += step) if (inked(x, y)) points.push(x, y);
      }
      return points;
    };
    let low = 0.5;
    let high = 40;
    let points = grid(high);
    for (let i = 0; i < 24; i += 1) {
      const step = (low + high) / 2;
      const found = grid(step);
      if (found.length / 2 > count) low = step;
      else {
        high = step;
        points = found;
      }
    }
    const dots = points.length / 2;
    // Centred on the drawing itself, not on the image's canvas, so a pose's
    // x and y say where the drawing's middle goes.
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let d = 0; d < dots; d += 1) {
      x0 = Math.min(x0, points[d * 2]); x1 = Math.max(x1, points[d * 2]);
      y0 = Math.min(y0, points[d * 2 + 1]); y1 = Math.max(y1, points[d * 2 + 1]);
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;

    const unit = SPAN / H;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const k = i * 3;
      // Particles left over when the grid is full double up on its dots.
      const d = i < dots ? i : (i * 7919) % dots;
      const x = points[d * 2];
      const y = points[d * 2 + 1];
      const p = Math.round(y) * W + Math.round(x);
      pos[k] = (x - cx) * unit;
      pos[k + 1] = -(y - cy) * unit;
      pos[k + 2] = 0;
      col[k] = data[p * 4] / 255;
      col[k + 1] = data[p * 4 + 1] / 255;
      col[k + 2] = data[p * 4 + 2] / 255;
    }
    return { pos, col };
  })();
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
