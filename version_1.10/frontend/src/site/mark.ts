/**
 * The FZ mark (public/view/static/favicon.svg): two strokes, the back one
 * offset below and left of the front one. The shape never changes; each look
 * colours it (theme.ts), and the tab icon and the boot mark follow the look.
 */

/** The back stroke's two polygons (red in the original). */
export const MARK_BACK = [
  '35.809,5.92 35.842,10.792 73.078,10.498 65.111,20.013 20.598,19.741 20.428,43.179 24.88,43.191 25.22,25.007 67.496,25.007 86.697,5.773',
  '40.702,32.104 35.842,32.104 35.538,43.812 54.297,44.083 45.754,53.237 20.032,53.003 20.032,97.548 40.645,77.998 40.633,65.148 36.224,65.198 36.224,76.712 24.241,86.812 24.428,58.281 46.276,58.659 67.496,38.839 40.579,38.683',
];

/** The front stroke's two polygons (teal in the original). */
export const MARK_FRONT = [
  '39.663,4.146 39.697,9.018 76.933,8.724 68.965,18.239 24.452,17.968 24.282,41.406 28.734,41.417 29.074,23.234 71.35,23.234 90.551,4',
  '44.556,30.331 39.697,30.331 39.392,42.039 58.151,42.31 49.608,51.464 23.886,51.23 23.886,95.774 44.5,76.224 44.488,63.375 40.078,63.426 40.078,74.938 28.095,85.038 28.282,56.508 50.132,56.886 71.35,37.066 44.434,36.91',
];

/** The mark as a standalone SVG document in two colours, on the favicon's 100×100 box. */
export function markSvg(back: string, front: string): string {
  const shapes = (points: string[], fill: string) => points.map((p) => `<polygon fill="${fill}" points="${p}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${shapes(MARK_BACK, back)}${shapes(MARK_FRONT, front)}</svg>`;
}

export function markDataUrl(back: string, front: string): string {
  return `data:image/svg+xml,${encodeURIComponent(markSvg(back, front))}`;
}

/**
 * The look's colours on every mark: the CSS variables the <Mark> component and
 * the boot screen's mark (index.html) read, and the browser tab's icon.
 */
export function paintMark(back: string, front: string) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--mark-back', back);
  root.style.setProperty('--mark-front', front);
  const url = markDataUrl(back, front);
  // A fresh <link>: some browsers keep the old icon when only the href changes.
  document.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove());
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/svg+xml';
  icon.href = url;
  document.head.appendChild(icon);
}
