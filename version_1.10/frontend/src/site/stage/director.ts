/**
 * The one door to the particle stage. three.js is the heaviest thing on the
 * site, so the stage loads in its own chunk after the first paint; anything
 * asked of it before then is remembered and replayed.
 */

import { useLayoutEffect, type RefObject } from 'react';
import { ScrollTrigger } from '../motion/motion';
import { hasLogo, logoCloud } from './logos';
import { registerCloud } from './shapes';
import type { Pose, Stage, StageFrame, StageStyle } from './Stage';

export type { StageFrame };

let instance: Stage | null = null;
let queued: { pose: Pose; duration?: number } | null = null;
/** Every page element following the particles; replayed onto the stage once it has loaded. */
const watching = new Set<{ points: [number, number, number][]; listener: (frame: StageFrame) => void; twist: boolean; stop?: () => void }>();
let lastPose: Pose | null = null;
let style: StageStyle = 'dark';
let projectToken = 0;

/** Where a project's logo sits: the right-hand column, clear of the text. */
const LOGO_POSE: Omit<Pose, 'shape'> = { x: 3.5, y: 0.05, scale: 0.54, rotY: -0.2, spin: 0, scrollTurn: 0.3, flow: 'left' };

export function mountStage(canvas: HTMLCanvasElement, reduced: boolean): () => void {
  let alive = true;
  void import('./Stage').then(({ Stage }) => {
    if (!alive) return;
    try {
      instance = new Stage(canvas, { reduced });
      instance.setStyle(style);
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
  /** Forms a project's logo (loaded on first use). The latest call wins. */
  goProject(slug: string, pose: Omit<Pose, 'shape'> = LOGO_POSE) {
    const token = ++projectToken;
    if (!hasLogo(slug)) {
      this.go({ ...pose, shape: 'grid' });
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
          instance.go({ ...pose, shape: `logo:${slug}` }, 1500);
        })
        .catch(() => token === projectToken && this.go({ ...pose, shape: 'grid' }));
    };
    run();
  },
  setStyle(next: StageStyle) {
    style = next;
    instance?.setStyle(next);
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
}
const active: Scene[] = [];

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
function leave(scene: Scene) {
  const was = inCharge(scene);
  drop(scene);
  const next = active[active.length - 1];
  if (was && next) {
    next.apply();
    stage.progress(next.progress());
  }
}

function useSceneTrigger(ref: RefObject<HTMLElement | null>, apply: () => void, enabled: boolean, key: unknown) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    let trigger: ScrollTrigger | null = null;
    const scene: Scene = { apply, progress: () => trigger?.progress ?? 0 };
    trigger = ScrollTrigger.create({
      trigger: element,
      start: 'top 62%',
      end: 'bottom 38%',
      onToggle: (self) => (self.isActive ? enter(scene) : leave(scene)),
      onUpdate: (self) => {
        if (inCharge(scene)) stage.progress(self.progress);
      },
    });
    return () => {
      drop(scene);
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
export function useScene(ref: RefObject<HTMLElement | null>, pose: Pose, enabled = true) {
  useSceneTrigger(
    ref,
    () => {
      projectToken += 1; // a section's own shape replaces any pending logo
      stage.go(pose);
    },
    enabled,
    null
  );
}

/** A section that shows a project's logo while it holds the screen. */
export function useProjectScene(ref: RefObject<HTMLElement | null>, slug: string) {
  useSceneTrigger(ref, () => stage.goProject(slug), true, slug);
}
