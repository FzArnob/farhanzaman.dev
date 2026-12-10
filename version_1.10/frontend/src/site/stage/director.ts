/**
 * The one door to the particle stage. three.js is the heaviest thing on the
 * site, so the stage loads in its own chunk after the first paint; anything
 * asked of it before then is remembered and replayed.
 */

import { useLayoutEffect, type RefObject } from 'react';
import { ScrollTrigger } from '../motion/motion';
import { hasLogo, logoCloud } from './logos';
import { pictureCloud } from './picture';
import { registerCloud } from './shapes';
import type { Pose, Stage, StageFrame, StageSkin, StageStyle } from './Stage';

export type { StageFrame };

let instance: Stage | null = null;
let queued: { pose: Pose; duration?: number } | null = null;
/** Every page element following the particles; replayed onto the stage once it has loaded. */
const watching = new Set<{ points: [number, number, number][]; listener: (frame: StageFrame) => void; twist: boolean; stop?: () => void }>();
let lastPose: Pose | null = null;
let style: StageStyle = 'dark';
let skin: StageSkin | null = null;
let projectToken = 0;

/**
 * Screen pixels per world unit where the shapes stand (z = 0). Mirrors the
 * stage's camera: a 35° vertical field of view from z = 10 (12.5 on tall
 * screens). Lets a page put a shape in a gap it has measured in pixels.
 */
export function pixelsPerUnit(): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const distance = w / h < 1 ? 12.5 : 10;
  return h / (2 * Math.tan((35 * Math.PI) / 360) * distance);
}

/**
 * Where to put a shape, at z = 0, so its middle shows at this point on screen
 * (CSS pixels). The camera turns to look a third of the way toward the shape
 * (camLook in Stage.ts), so a shape at x shows nearer the middle than x alone
 * says: the angle it is seen at is atan(x / d) - atan(0.35 x / d). That is
 * solved for x here.
 */
export function worldAt(x: number, y: number): { x: number; y: number } {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const distance = w / h < 1 ? 12.5 : 10;
  const focal = h / 2 / Math.tan((35 * Math.PI) / 360);
  const seen = Math.atan((x - w / 2) / focal);
  const angle = (worldX: number) => Math.atan(worldX / distance) - Math.atan((0.35 * worldX) / distance);
  let low = -40;
  let high = 40;
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2;
    if (angle(mid) < seen) low = mid;
    else high = mid;
  }
  return { x: (low + high) / 2, y: -(y - h / 2) / pixelsPerUnit() };
}

/** Where a project's logo sits: the right-hand column, clear of the text. */
const LOGO_POSE: Omit<Pose, 'shape'> = { x: 3.5, y: 0.05, scale: 0.54, rotY: -0.2, spin: 0, scrollTurn: 0.3, flow: 'left' };

export function mountStage(canvas: HTMLCanvasElement, reduced: boolean): () => void {
  let alive = true;
  void import('./Stage').then(({ Stage }) => {
    if (!alive) return;
    try {
      instance = new Stage(canvas, { reduced });
      instance.setStyle(style);
      instance.setSkin(skin);
    } catch {
      // No WebGL: the site reads fine without the particles.
      canvas.remove();
      return;
    }
    if (queued) instance.go(queued.pose, queued.duration);
    queued = null;
    for (const entry of watching) entry.stop = instance.watch(entry.points, entry.listener, entry.twist);
  });
  return () => {
    alive = false;
    instance?.dispose();
    instance = null;
  };
}

export const stage = {
  /** The page's own shape: shown now, and again whenever the visitor is back above its first section. */
  page(pose: Pose | null) {
    pagePose = pose;
    if (pose) this.go(pose);
  },
  go(pose: Pose, duration?: number) {
    lastPose = pose;
    if (instance) instance.go(pose, duration);
    else queued = { pose, duration };
  },
  progress(value: number) {
    instance?.progress(value);
  },
  burst() {
    instance?.burst();
  },
  /**
   * Forms a project's logo (loaded on first use). The latest call wins.
   * `onStart` runs when the particles actually begin to move, which can be a
   * moment later the first time a logo is sampled.
   */
  goProject(slug: string, pose: Omit<Pose, 'shape'> = LOGO_POSE, duration = 1500, onStart?: () => void) {
    const token = ++projectToken;
    if (!hasLogo(slug)) {
      this.go({ ...pose, shape: 'grid' });
      onStart?.();
      return;
    }
    const run = () => {
      if (!instance) {
        window.setTimeout(run, 200);
        return;
      }
      void logoCloud(slug, instance.count)
        .then((cloud) => {
          if (token !== projectToken || !instance) return;
          registerCloud(`logo:${slug}`, cloud);
          instance.go({ ...pose, shape: `logo:${slug}` }, duration);
          onStart?.();
        })
        .catch(() => token === projectToken && this.go({ ...pose, shape: 'grid' }));
    };
    run();
  },
  /**
   * Samples these projects' logos ahead of time, one at a time in idle
   * moments, so a list that switches logo as it scrolls never waits on one.
   * The returned function stops whatever is still queued.
   */
  preloadProjects(slugs: string[]): () => void {
    let stopped = false;
    const queue = slugs.filter(hasLogo);
    const idle = (next: () => void) => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(next, { timeout: 600 });
      else setTimeout(next, 60);
    };
    const step = () => {
      if (stopped) return;
      if (!instance) {
        window.setTimeout(step, 200);
        return;
      }
      const slug = queue.shift();
      if (!slug) return;
      void logoCloud(slug, instance.count)
        .catch(() => undefined)
        .then(() => idle(step));
    };
    idle(step);
    return () => {
      stopped = true;
    };
  },
  /**
   * A picture (a transparent PNG) as the shape, once it has been sampled.
   * Until then the particles keep whatever they were doing.
   */
  goPicture(name: string, src: string, pose: Omit<Pose, 'shape'>) {
    const token = ++projectToken;
    const run = () => {
      if (!instance) {
        window.setTimeout(run, 200);
        return;
      }
      void pictureCloud(src, instance.count)
        .then((cloud) => {
          if (token !== projectToken || !instance) return;
          registerCloud(`logo:${name}`, cloud);
          lastPose = { ...pose, shape: `logo:${name}` };
          instance.go(lastPose, 1500);
        })
        .catch(() => token === projectToken && this.go({ ...pose, shape: 'scatter' }));
    };
    run();
  },
  setStyle(next: StageStyle) {
    style = next;
    instance?.setStyle(next);
  },
  /** A skin's particle palette over the style, or none. */
  setSkin(next: StageSkin | null) {
    skin = next;
    instance?.setSkin(next);
  },
  /**
   * Hears, every frame, where these points of the current shape are on screen,
   * so page elements can ride on the particles. Works before the stage has
   * loaded (it starts once it has); with no WebGL it never fires. With
   * `twist`, the points turn with the shape's twisting particles.
   */
  watch(points: [number, number, number][], listener: (frame: StageFrame) => void, twist = false): () => void {
    const entry: { points: typeof points; listener: typeof listener; twist: boolean; stop?: () => void } = { points, listener, twist };
    watching.add(entry);
    if (instance) entry.stop = instance.watch(points, listener, twist);
    return () => {
      entry.stop?.();
      watching.delete(entry);
    };
  },
  get pose() {
    return lastPose;
  },
};

/*
 * Sections overlap near their edges: the next one switches on (its top at 62%)
 * before the last one switches off (its bottom at 38%). So the director keeps
 * every active section in the order they switched on; the newest is in charge.
 * When it switches off, the shape goes back to whichever is still on screen,
 * and only the section in charge reports its scroll progress. Without this a
 * small scroll back and forth near an edge could leave one section's shape
 * stuck over the next, and two sections' progress fought over the same shape.
 */
interface Scene {
  apply: () => void;
  progress: () => number;
  element: HTMLElement;
}
const active: Scene[] = [];
/** Every section with a shape on the current page, active or not. */
const mounted = new Set<Scene>();
/** The page's own shape, for the top of a page above its first section. */
let pagePose: Pose | null = null;

function drop(scene: Scene) {
  const at = active.indexOf(scene);
  if (at >= 0) active.splice(at, 1);
}
function inCharge(scene: Scene) {
  return active[active.length - 1] === scene;
}
function enter(scene: Scene) {
  drop(scene);
  active.push(scene);
  scene.apply();
  stage.progress(scene.progress());
}
/**
 * A section switches off. If another is still on, it takes over. If none is
 * and the visitor scrolled up out of it, into a stretch with no shape of its
 * own, the shape of the section above comes back (or the page's own shape at
 * the top), so a shape never lingers over the part of the page it belongs below.
 */
function leave(scene: Scene, upward: boolean) {
  const was = inCharge(scene);
  drop(scene);
  const next = active[active.length - 1];
  if (was && next) {
    next.apply();
    stage.progress(next.progress());
    return;
  }
  if (!was || !upward) return;
  const top = scene.element.getBoundingClientRect().top;
  let above: Scene | null = null;
  let aboveTop = -Infinity;
  for (const other of mounted) {
    const at = other.element.getBoundingClientRect().top;
    if (other !== scene && at < top && at > aboveTop) {
      above = other;
      aboveTop = at;
    }
  }
  if (above) {
    above.apply();
    stage.progress(1);
  } else if (pagePose) {
    stage.go(pagePose);
  }
}

function useSceneTrigger(
  ref: RefObject<HTMLElement | null>,
  apply: () => void,
  enabled: boolean,
  key: unknown,
  start = 'top 62%'
) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    let trigger: ScrollTrigger | null = null;
    const scene: Scene = { apply, progress: () => trigger?.progress ?? 0, element };
    mounted.add(scene);
    trigger = ScrollTrigger.create({
      trigger: element,
      start,
      end: 'bottom 38%',
      onToggle: (self) => (self.isActive ? enter(scene) : leave(scene, self.direction < 0)),
      onUpdate: (self) => {
        if (inCharge(scene)) stage.progress(self.progress);
      },
    });
    return () => {
      drop(scene);
      mounted.delete(scene);
      trigger?.kill();
    };
    // The pose is a literal per section; it never changes for the same element.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, enabled, key]);
}

/**
 * Binds a section to a pose: while the section holds the middle of the screen
 * the particles take that shape, and scrolling through it turns the shape.
 */
export function useScene(ref: RefObject<HTMLElement | null>, pose: Pose | (() => Pose), enabled = true, start?: string) {
  useSceneTrigger(
    ref,
    () => {
      projectToken += 1; // a section's own shape replaces any pending logo
      // A function is measured each time the section takes over, so the shape
      // fits the page as it is laid out now.
      stage.go(typeof pose === 'function' ? pose() : pose);
    },
    enabled,
    null,
    start
  );
}

/** A section that shows a picture (see picture.ts) while it holds the screen. */
export function usePictureScene(
  ref: RefObject<HTMLElement | null>,
  name: string,
  src: string,
  pose: Omit<Pose, 'shape'> | (() => Omit<Pose, 'shape'>)
) {
  useSceneTrigger(ref, () => stage.goPicture(name, src, typeof pose === 'function' ? pose() : pose), true, src);
}

/** A section that shows a project's logo while it holds the screen. */
export function useProjectScene(ref: RefObject<HTMLElement | null>, slug: string) {
  useSceneTrigger(ref, () => stage.goProject(slug), true, slug);
}
