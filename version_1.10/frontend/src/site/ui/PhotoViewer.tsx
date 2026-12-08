import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll } from '../motion/motion';
import { Icon } from './Icons';

export interface Photo {
  src: string;
  thumb?: string;
  title?: string;
  caption?: string;
}

interface Props {
  photos: Photo[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** For pictures on hosts that refuse a referrer (project screenshots). */
  noReferrer?: boolean;
}

const MIN = 1;
const STEP = 1.5;

type View = { s: number; x: number; y: number };
type Point = { x: number; y: number };

/**
 * A photo viewer that behaves like a photo app: zoom with the wheel, a pinch,
 * a double tap or the buttons; drag to move around a zoomed picture; swipe or
 * use the arrows to change picture; swipe down or Esc to close. The thumbnail
 * strip jumps anywhere. Rendered on <body> so no pane of glass can trap it.
 */
export function PhotoViewer({ photos, index, onIndex, onClose, noReferrer }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{
    kind: 'pan' | 'swipe' | 'pinch' | null;
    start: Point;
    origin: View;
    dist: number;
    moved: boolean;
    onImage: boolean;
  }>({ kind: null, start: { x: 0, y: 0 }, origin: { s: 1, x: 0, y: 0 }, dist: 0, moved: false, onImage: false });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [chrome, setChrome] = useState(true);
  const count = photos.length;
  const photo = photos[index];
  /** How far in is worth going: three times the picture's own pixels, at least 3x, at most 8x. */
  const maxZoom = useRef(4);
  const MAX_ = () => maxZoom.current;

  const go = useCallback((by: number) => onIndex((index + by + count) % count), [index, count, onIndex]);

  /** Keeps a zoomed picture covering the screen: no dragging it off into the void. */
  const clamp = (next: View): View => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return next;
    const s = Math.min(MAX_(), Math.max(MIN, next.s));
    const maxX = Math.max(0, (img.offsetWidth * s - stage.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * s - stage.clientHeight) / 2);
    return { s, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
  };

  const apply = (next: View, animate = false, free = false) => {
    view.current = free ? next : clamp(next);
    const img = imgRef.current;
    if (!img) return;
    img.style.transition = animate ? 'transform 0.32s cubic-bezier(0.33, 1, 0.68, 1)' : 'none';
    const { s, x, y } = view.current;
    img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`;
    setZoom(Math.round(s * 100) / 100);
  };

  /** Zooms to `s`, keeping the point under `at` (relative to the stage centre) where it is. */
  const zoomTo = (s: number, at: Point = { x: 0, y: 0 }, animate = true) => {
    const from = view.current;
    const ns = Math.min(MAX_(), Math.max(MIN, s));
    const k = ns / from.s;
    apply({ s: ns, x: at.x - (at.x - from.x) * k, y: at.y - (at.y - from.y) * k }, animate);
  };

  const fromCentre = (clientX: number, clientY: number): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };

  // A new picture starts whole and centred.
  useLayoutEffect(() => {
    setLoaded(false);
    apply({ s: 1, x: 0, y: 0 });
    stripRef.current?.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [index]);

  // The neighbours load in the background so stepping through feels instant.
  useEffect(() => {
    if (count < 2) return;
    for (const by of [1, -1]) {
      const next = new Image();
      if (noReferrer) next.referrerPolicy = 'no-referrer';
      next.src = photos[(index + by + count) % count].src;
    }
  }, [index, count, photos, noReferrer]);

  useEffect(() => {
    lockScroll(true);
    return () => lockScroll(false);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight' && view.current.s === 1) go(1);
      else if (event.key === 'ArrowLeft' && view.current.s === 1) go(-1);
      else if (event.key === '+' || event.key === '=') zoomTo(view.current.s * STEP);
      else if (event.key === '-' || event.key === '_') zoomTo(view.current.s / STEP);
      else if (event.key === '0') apply({ s: 1, x: 0, y: 0 }, true);
      else if (view.current.s > 1 && event.key.startsWith('Arrow')) {
        const d = 80;
        const { s, x, y } = view.current;
        const dx = event.key === 'ArrowLeft' ? d : event.key === 'ArrowRight' ? -d : 0;
        const dy = event.key === 'ArrowUp' ? d : event.key === 'ArrowDown' ? -d : 0;
        apply({ s, x: x + dx, y: y + dy }, true);
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);

  // The wheel (and a trackpad pinch, which arrives as a wheel with ctrl) zooms at the pointer.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018));
      zoomTo(view.current.s * factor, fromCentre(event.clientX, event.clientY), false);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, []);

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };
  const middle = (): Point => {
    const [a, b] = [...pointers.current.values()];
    return fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2);
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if ((event.target as HTMLElement).closest('button')) return;
    stageRef.current?.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2) {
      Object.assign(g, { kind: 'pinch', dist: distance(), origin: { ...view.current }, start: middle(), moved: true });
    } else if (pointers.current.size === 1) {
      Object.assign(g, {
        kind: view.current.s > 1 ? 'pan' : 'swipe',
        start: { x: event.clientX, y: event.clientY },
        origin: { ...view.current },
        moved: false,
        onImage: event.target === imgRef.current,
      });
    }
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (g.kind === 'pinch' && pointers.current.size === 2) {
      const s = Math.min(MAX_(), Math.max(MIN * 0.8, (g.origin.s * distance()) / g.dist));
      const at = middle();
      const k = s / g.origin.s;
      // Zoom about where the fingers started, then follow the fingers as they move.
      apply({ s, x: at.x - (g.start.x - g.origin.x) * k, y: at.y - (g.start.y - g.origin.y) * k }, false, s < 1);
      return;
    }
    const dx = event.clientX - g.start.x;
    const dy = event.clientY - g.start.y;
    if (Math.hypot(dx, dy) > 6) g.moved = true;
    if (g.kind === 'pan') apply({ s: g.origin.s, x: g.origin.x + dx, y: g.origin.y + dy });
    // Unzoomed, the picture follows the finger a little: sideways to change, down to close.
    else if (g.kind === 'swipe' && g.moved) apply({ s: 1, x: dx, y: Math.max(0, dy) * 0.9 }, false, true);
  };

  const onPointerUp = (event: ReactPointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (g.kind === 'pinch') {
      if (pointers.current.size === 1) {
        // One finger still down: carry on as a pan from here.
        const [p] = [...pointers.current.values()];
        Object.assign(g, { kind: view.current.s > 1 ? 'pan' : 'swipe', start: p, origin: { ...view.current }, moved: true });
        if (view.current.s <= 1) apply({ s: 1, x: 0, y: 0 }, true);
      } else {
        g.kind = null;
        if (view.current.s <= 1) apply({ s: 1, x: 0, y: 0 }, true);
      }
      return;
    }
    if (pointers.current.size) return;
    const dx = event.clientX - g.start.x;
    const dy = event.clientY - g.start.y;
    const kind = g.kind;
    g.kind = null;

    if (kind === 'swipe' && g.moved) {
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) && count > 1) go(dx < 0 ? 1 : -1);
      else if (dy > 120 && dy > Math.abs(dx)) onClose();
      else apply({ s: 1, x: 0, y: 0 }, true);
      return;
    }
    if (g.moved) return;

    // A tap. Two quick taps zoom in at that spot (or back out); one tap on the
    // dark around the picture closes; one tap on the picture shows or hides the controls.
    const now = performance.now();
    const last = lastTap.current;
    if (now - last.t < 300 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 30) {
      lastTap.current.t = 0;
      if (view.current.s > 1) apply({ s: 1, x: 0, y: 0 }, true);
      else zoomTo(2.5, fromCentre(event.clientX, event.clientY));
      return;
    }
    lastTap.current = { t: now, x: event.clientX, y: event.clientY };
    if (!g.onImage && view.current.s === 1) onClose();
    else if (g.onImage) window.setTimeout(() => lastTap.current.t === now && setChrome((on) => !on), 300);
  };

  const zoomed = zoom > 1.01;

  return createPortal(
    <div
      className={`viewer${chrome ? '' : ' is-bare'}${zoomed ? ' is-zoomed' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={photo.title ? `${photo.title}, picture ${index + 1} of ${count}` : `Picture ${index + 1} of ${count}`}
    >
      <div className="viewer-bar">
        <span className="viewer-count">
          {index + 1} / {count}
        </span>
        <div className="viewer-tools">
          <button type="button" onClick={() => zoomTo(view.current.s / STEP)} disabled={!zoomed} aria-label="Zoom out">
            <Icon name="minus" size={18} />
          </button>
          <button type="button" className="viewer-zoom" onClick={() => apply({ s: 1, x: 0, y: 0 }, true)} aria-label="Fit to screen">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => zoomTo(view.current.s * STEP)} disabled={zoom >= maxZoom.current - 0.01} aria-label="Zoom in">
            <Icon name="plus" size={18} />
          </button>
          <a href={photo.src} target="_blank" rel="noreferrer" aria-label="Open the original" title="Open the original">
            <Icon name="external" size={17} />
          </a>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={20} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className="viewer-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {!loaded && photo.thumb && <img className="viewer-blur" src={photo.thumb} alt="" aria-hidden="true" />}
        <img
          key={photo.src}
          ref={imgRef}
          className={`viewer-img${loaded ? ' is-loaded' : ''}`}
          src={photo.src}
          alt={photo.title ?? ''}
          draggable={false}
          referrerPolicy={noReferrer ? 'no-referrer' : undefined}
          onLoad={(event) => {
            const img = event.currentTarget;
            maxZoom.current = Math.min(8, Math.max(3, (img.naturalWidth / (img.offsetWidth || img.naturalWidth)) * 3));
            setLoaded(true);
          }}
          onError={() => setLoaded(true)}
        />
        {!loaded && <span className="viewer-spin" aria-hidden="true" />}
      </div>

      {count > 1 && (
        <>
          <button type="button" className="viewer-step is-prev" onClick={() => go(-1)} aria-label="Previous picture">
            <Icon name="arrow-left" size={20} />
          </button>
          <button type="button" className="viewer-step is-next" onClick={() => go(1)} aria-label="Next picture">
            <Icon name="arrow" size={20} />
          </button>
        </>
      )}

      <div className="viewer-foot">
        {(photo.title || photo.caption) && (
          <p className="viewer-caption">
            {photo.title} {photo.caption && <small>{photo.caption}</small>}
          </p>
        )}
        {count > 1 && (
          <div ref={stripRef} className="viewer-strip">
            {photos.map((item, i) => (
              <button
                key={item.src}
                type="button"
                className={i === index ? 'is-on' : ''}
                onClick={() => onIndex(i)}
                aria-label={`Picture ${i + 1}${item.title ? `: ${item.title}` : ''}`}
                aria-current={i === index}
              >
                <img src={item.thumb ?? item.src} alt="" loading="lazy" referrerPolicy={noReferrer ? 'no-referrer' : undefined} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
