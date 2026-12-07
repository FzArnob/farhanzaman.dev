/**
 * The one door to the particle stage. three.js is the heaviest thing on the
 * site, so the stage loads in its own chunk after the first paint; anything
 * asked of it before then is remembered and replayed.
 */

import { useLayoutEffect, type RefObject } from 'react';
import { ScrollTrigger } from '../motion/motion';
import { hasLogo, logoCloud } from './logos';
import { registerCloud } from './shapes';
import type { Pose, Stage, StageStyle } from './Stage';

let instance: Stage | null = null;
let queued: { pose: Pose; duration?: number } | null = null;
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
  get pose() {
    return lastPose;
  },
};

/**
 * Binds a section to a pose: while the section holds the middle of the screen
 * the particles take that shape, and scrolling through it turns the shape.
 */
export function useScene(ref: RefObject<HTMLElement | null>, pose: Pose, enabled = true) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const trigger = ScrollTrigger.create({
      trigger: element,
      start: 'top 62%',
      end: 'bottom 38%',
      onToggle: (self) => {
        if (self.isActive) {
          projectToken += 1; // a section's own shape replaces any pending logo
          stage.go(pose);
        }
      },
      onUpdate: (self) => stage.progress(self.progress),
    });
    return () => trigger.kill();
    // The pose is a literal per section; it never changes for the same element.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, enabled]);
}

/** A section that shows a project's logo while it holds the screen. */
export function useProjectScene(ref: RefObject<HTMLElement | null>, slug: string) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const trigger = ScrollTrigger.create({
      trigger: element,
      start: 'top 62%',
      end: 'bottom 38%',
      onToggle: (self) => {
        if (self.isActive) stage.goProject(slug);
      },
      onUpdate: (self) => stage.progress(self.progress),
    });
    return () => trigger.kill();
  }, [ref, slug]);
}
