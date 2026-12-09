/**
 * Smooth scrolling and the reveal vocabulary. Markup opts in with data
 * attributes, so pages stay declarative:
 *
 *   data-split="chars"   characters rise out of a mask (headlines)
 *   data-split="words"   words rise, one after another
 *   data-split="lines"   lines unmask from below (paragraphs)
 *   data-reveal          fades up; data-reveal="stagger" does its children in turn;
 *                        data-reveal="row" lifts a row of cards together, fading left to right
 *   data-count="42"      counts up from zero (data-decimals="2" for 1.36)
 *   data-scrub           words light up as you scroll past (the thesis);
 *                        inside data-scrub-zone, across that whole block
 *   data-draw            an SVG path or line draws itself
 *
 * Everything waits until the element scrolls into view, and runs once.
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

export { gsap, ScrollTrigger, SplitText };

export const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis: Lenis | null = null;

export function startSmoothScroll(): () => void {
  if (reducedMotion) return () => undefined;
  lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
  lenis.on('scroll', ScrollTrigger.update);
  // Pages render after Lenis measured them: re-measure whenever layout settles.
  const remeasure = () => lenis?.resize();
  ScrollTrigger.addEventListener('refresh', remeasure);
  const raf = (time: number) => lenis?.raf(time * 1000);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);
  return () => {
    ScrollTrigger.removeEventListener('refresh', remeasure);
    gsap.ticker.remove(raf);
    lenis?.destroy();
    lenis = null;
  };
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}

/** Glides back to the top (the back-to-top button); a running preview stops first. */
export function scrollToTopSmooth() {
  stopPreview();
  if (lenis) lenis.scrollTo(0, { duration: reducedMotion ? 0 : 1.2 });
  else window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
}

export function scrollToElement(target: string | HTMLElement) {
  const element = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!element) return;
  if (lenis) {
    lenis.resize();
    lenis.scrollTo(element, { offset: -24, duration: 1.4 });
  }
  else element.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
}

/* ------------------------------------------------------------- preview */

/*
 * Preview: the page scrolls itself from where it is to the bottom at a calm,
 * steady pace, so every pinned scene and reveal plays in order. It stops at
 * the bottom, on the stop button, or the moment the visitor scrolls, swipes
 * or presses a key themselves (the preview's own buttons don't count).
 */
export interface PreviewState {
  running: boolean;
  /** 0 to 1, how far down the page. */
  progress: number;
  /** The pace, as a multiple of the default. */
  speed: number;
}

/** The paces a visitor can pick, in the order the speed button steps through; 1 is the default. */
export const PREVIEW_SPEEDS = [0.5, 1, 1.5] as const;
// A new key: the old one stored paces on the earlier, faster scale.
const SPEED_KEY = 'preview-pace';
let previewSpeed = (() => {
  try {
    const kept = Number(localStorage.getItem(SPEED_KEY));
    return (PREVIEW_SPEEDS as readonly number[]).includes(kept) ? kept : 1;
  } catch {
    return 1;
  }
})();
let emitPreview: (() => void) | null = null;

export function getPreviewSpeed(): number {
  return previewSpeed;
}

/** The next pace, wrapping from the fastest back to the slowest; takes effect at once, even mid-run. */
export function cyclePreviewSpeed(): number {
  const index = (PREVIEW_SPEEDS as readonly number[]).indexOf(previewSpeed);
  previewSpeed = PREVIEW_SPEEDS[(index + 1) % PREVIEW_SPEEDS.length];
  try {
    localStorage.setItem(SPEED_KEY, String(previewSpeed));
  } catch {
    /* private mode: the pace just is not kept */
  }
  emitPreview?.();
  return previewSpeed;
}
type PreviewListener = (state: PreviewState) => void;
const previewListeners = new Set<PreviewListener>();
let stopCurrentPreview: (() => void) | null = null;

export function onPreview(listener: PreviewListener): () => void {
  previewListeners.add(listener);
  return () => previewListeners.delete(listener);
}

export function isPreviewing(): boolean {
  return stopCurrentPreview !== null;
}

export function stopPreview() {
  stopCurrentPreview?.();
}

export function startPreview() {
  if (stopCurrentPreview) return;
  const root = document.documentElement;
  const bottom = () => Math.max(0, root.scrollHeight - window.innerHeight);
  // At 1x, about one screen every seven and a third seconds; the visitor can
  // change the pace while it runs.
  const speed = () => (window.innerHeight / 7.33) * previewSpeed;
  let y = window.scrollY;
  let last = performance.now();
  let frame = 0;
  const emit = (running: boolean) => {
    const state = { running, progress: Math.min(1, y / Math.max(1, bottom())), speed: previewSpeed };
    previewListeners.forEach((listener) => listener(state));
  };
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    y = Math.min(bottom(), y + speed() * dt);
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
    emit(true);
    if (y >= bottom() - 1) {
      stop();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  // The visitor taking the wheel ends the preview at once; pressing the
  // preview's own controls (the speed, say) is not taking over.
  const own = (event: Event) => event.target instanceof Element && event.target.closest('.preview-ctl') !== null;
  const takeOver = (event: Event) => {
    if (!own(event)) stop();
  };
  const onKey = (event: KeyboardEvent) => {
    if (own(event)) return;
    if (['Escape', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) stop();
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('wheel', takeOver);
    window.removeEventListener('touchstart', takeOver);
    window.removeEventListener('keydown', onKey);
    root.classList.remove('is-previewing');
    stopCurrentPreview = null;
    emitPreview = null;
    emit(false);
  };
  stopCurrentPreview = stop;
  emitPreview = () => emit(true);
  window.addEventListener('wheel', takeOver, { passive: true });
  window.addEventListener('touchstart', takeOver, { passive: true });
  window.addEventListener('keydown', onKey);
  root.classList.add('is-previewing');
  lenis?.resize();
  emit(true);
  frame = requestAnimationFrame(tick);
}

/** Freezes the page behind a full-screen layer (the chat, the menu). */
export function lockScroll(locked: boolean) {
  if (locked) stopPreview();
  if (locked) lenis?.stop();
  else lenis?.start();
  document.documentElement.classList.toggle('is-locked', locked);
}

const once = { start: 'top 86%', once: true } as const;

type Look = 'dark' | 'classic' | 'retro';
const look = (): Look => (document.documentElement.dataset.theme as Look) || 'dark';

/** Wires every data-* reveal inside `root`. Returns the cleanup. */
export function reveal(root: HTMLElement): () => void {
  if (reducedMotion) {
    root.querySelectorAll<HTMLElement>('[data-count]').forEach((element) => {
      element.textContent = element.dataset.count ?? '';
    });
    root.querySelectorAll<HTMLElement>('[data-scrub] .w').forEach((element) => element.classList.add('lit'));
    return () => undefined;
  }

  const splits: SplitText[] = [];
  const style = look();
  const ctx = gsap.context(() => {
    root.querySelectorAll<HTMLElement>('[data-split]').forEach((element) => {
      const kind = element.dataset.split as 'chars' | 'words' | 'lines';
      const delay = Number(element.dataset.delay ?? 0);
      const scrollTrigger = { trigger: element, ...once };

      if (style === 'retro') {
        // A terminal types it out, each character fading in just behind the last.
        const split = SplitText.create(element, { type: 'chars,words', aria: 'auto' });
        splits.push(split);
        gsap.from(split.chars, {
          autoAlpha: 0,
          duration: 0.35,
          stagger: Math.min(0.03, 1.2 / Math.max(split.chars.length, 1)),
          ease: 'power1.out',
          delay,
          scrollTrigger,
        });
        return;
      }

      const split = SplitText.create(element, {
        type: kind === 'lines' ? 'lines' : `lines,${kind}`,
        mask: style === 'classic' ? undefined : 'lines',
        linesClass: 'split-line',
        aria: 'auto',
      });
      splits.push(split);
      const targets = kind === 'chars' ? split.chars : kind === 'words' ? split.words : split.lines;

      if (style === 'classic') {
        // Ink settling on paper: out of a soft blur, unhurried.
        gsap.from(targets, {
          autoAlpha: 0,
          y: kind === 'lines' ? 14 : 10,
          filter: 'blur(8px)',
          duration: 1.4,
          ease: 'power2.out',
          stagger: kind === 'chars' ? 0.03 : kind === 'words' ? 0.06 : 0.12,
          delay,
          scrollTrigger,
        });
        return;
      }

      gsap.from(targets, {
        yPercent: 115,
        rotate: kind === 'chars' ? 6 : 0,
        duration: kind === 'lines' ? 1.05 : 0.9,
        ease: 'expo.out',
        stagger: kind === 'chars' ? 0.022 : kind === 'words' ? 0.045 : 0.09,
        delay,
        scrollTrigger,
      });
    });

    root.querySelectorAll<HTMLElement>('[data-reveal]').forEach((element) => {
      // "row": a row of cards side by side. They rise together and only the
      // fade runs left to right, so the row never looks like a staircase.
      const row = element.dataset.reveal === 'row';
      const stagger = row || element.dataset.reveal === 'stagger';
      const targets = stagger ? element.children : element;
      const common = { delay: Number(element.dataset.delay ?? 0), scrollTrigger: { trigger: element, ...once } };
      const each = (gap: number) => (row ? { each: gap, ease: 'none' } : stagger ? gap : 0);
      if (row) gsap.from(targets, { y: 18, duration: style === 'classic' ? 1.3 : 1, ease: 'power3.out', ...common });
      if (style === 'classic') {
        gsap.from(targets, { ...(row ? {} : { y: 16 }), autoAlpha: 0, filter: 'blur(6px)', duration: 1.3, ease: 'power2.out', stagger: each(0.1), ...common });
      } else {
        gsap.from(targets, { ...(row ? {} : { y: 28 }), autoAlpha: 0, duration: 1, ease: 'power3.out', stagger: each(0.08), ...common });
      }
    });

    root.querySelectorAll<HTMLElement>('[data-count]').forEach((element) => {
      const end = Number(element.dataset.count ?? 0);
      const digits = Number(element.dataset.decimals ?? 0);
      const format = (value: number) => value.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
      const counter = { value: 0 };
      element.textContent = format(0);
      gsap.to(counter, {
        value: end,
        duration: 1.8,
        ease: 'power2.out',
        onUpdate: () => {
          element.textContent = format(counter.value);
        },
        scrollTrigger: { trigger: element, ...once },
      });
    });

    root.querySelectorAll<HTMLElement>('[data-scrub]').forEach((element) => {
      const words = element.querySelectorAll<HTMLElement>('.w');
      // Inside a pinned (sticky) block, the block's own scroll distance drives it.
      const zone = element.closest<HTMLElement>('[data-scrub-zone]');
      ScrollTrigger.create({
        trigger: zone ?? element,
        start: zone ? 'top 35%' : 'top 78%',
        end: zone ? 'bottom 95%' : 'bottom 42%',
        scrub: true,
        onUpdate: (self) => {
          const lit = Math.round(self.progress * words.length);
          words.forEach((word, index) => word.classList.toggle('lit', index < lit));
        },
      });
    });

    root.querySelectorAll<SVGGeometryElement>('[data-draw]').forEach((element) => {
      const length = element.getTotalLength();
      gsap.fromTo(
        element,
        { strokeDasharray: length, strokeDashoffset: length },
        {
          strokeDashoffset: 0,
          duration: 1.8,
          ease: 'power2.inOut',
          scrollTrigger: { trigger: element, ...once },
        }
      );
    });
  }, root);

  return () => {
    ctx.revert();
    splits.forEach((split) => split.revert());
  };
}
