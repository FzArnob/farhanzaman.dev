/**
 * Visitor tracking for the 1.10 site. Every action is queued by lib/collect.ts
 * and sent in batches; each becomes one row in visitor_tracking, and the
 * admin's daily summaries are built from them.
 *
 *   page      HOME, WORK, CASE_STUDY, ABOUT, HOBBIES, SYNCBOT, NOT_FOUND
 *   feature   what was used: SECTION, NAV, CTA, PROJECT, PROJECT_LINK, AGENT,
 *             CONTACT_FORM, SOCIAL, RESUME, ART_ITEM, GAMING_VIDEO, SCROLL_DEPTH,
 *             SESSION, FILTER, THEME
 *   activity  PAGE_VIEW, VIEW, CLICK, SUBMIT, ASK, SCROLL, LEAVE
 *   action    the detail: a section id, a project slug, a model, "50" (% scrolled)…
 *   value     a number that goes with it: percent scrolled, seconds on screen
 *   data      small extras: the page view's id (pv), so its scrolls and time join it
 *
 * Fire and forget: tracking never slows or breaks the page.
 */

import { collect, uid } from '../lib/collect';

export type PageTag = 'HOME' | 'WORK' | 'CASE_STUDY' | 'ABOUT' | 'HOBBIES' | 'SYNCBOT' | 'NOT_FOUND';
export type Feature =
  | 'FULL_PAGE'
  | 'SECTION'
  | 'NAV'
  | 'CTA'
  | 'PROJECT'
  | 'PROJECT_LINK'
  | 'AGENT'
  | 'CONTACT_FORM'
  | 'SOCIAL'
  | 'RESUME'
  | 'ART_ITEM'
  | 'GAMING_VIDEO'
  | 'SCROLL_DEPTH'
  | 'SESSION'
  | 'FILTER'
  | 'THEME';
export type Activity = 'PAGE_VIEW' | 'VIEW' | 'CLICK' | 'SUBMIT' | 'ASK' | 'SCROLL' | 'LEAVE';

let page: PageTag = 'HOME';

export function setPage(next: PageTag) {
  page = next;
}

export function track(
  feature: Feature,
  activity: Activity,
  action: string,
  extra: { value?: number; data?: Record<string, unknown>; path?: string } = {}
) {
  collect({
    pg: page,
    f: feature,
    a: activity,
    x: action.slice(0, 250),
    path: (extra.path ?? window.location.pathname).slice(0, 255),
    v: extra.value,
    d: extra.data,
  });
}

/**
 * A page view, how far down it was read (in quarters), and how long it was on
 * screen: reported each time the tab is hidden (the last moment a phone gives)
 * and when the visitor moves on. Hidden time is not counted; the summaries
 * keep the longest report of each page view.
 */
export function trackPage(next: PageTag, detail = 'VISIT'): () => void {
  setPage(next);
  const pv = uid();
  // This page's own address: the last report runs after the router has moved on.
  const path = window.location.pathname;
  track('FULL_PAGE', 'PAGE_VIEW', detail, { data: { pv, vw: window.innerWidth, vh: window.innerHeight }, path });
  const reached = new Set<number>();
  let shownMs = 0;
  let visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;

  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return;
    const quarter = Math.floor((window.scrollY / max) * 4) * 25;
    for (const mark of [25, 50, 75, 100]) {
      if (quarter >= mark && !reached.has(mark)) {
        reached.add(mark);
        track('SCROLL_DEPTH', 'SCROLL', String(mark), { value: mark, data: { pv }, path });
      }
    }
  };
  const settle = () => {
    if (visibleSince) {
      shownMs += Date.now() - visibleSince;
      visibleSince = 0;
    }
  };
  const report = () => {
    const seconds = Math.round(shownMs / 1000);
    const bucket = seconds < 10 ? '<10s' : seconds < 30 ? '10-30s' : seconds < 60 ? '30-60s' : seconds < 180 ? '1-3m' : '3m+';
    track('SESSION', 'LEAVE', bucket, { value: seconds, data: { pv }, path });
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      settle();
      report();
    } else if (!visibleSince) {
      visibleSince = Date.now();
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  // On document: runs before the collector's own listener on window sends the queue.
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVisibility);
    settle();
    report();
  };
}

/** One SECTION/VIEW per section per page view, the first time it is half on screen. */
export function trackSections(root: HTMLElement): () => void {
  const seen = new Set<string>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.track;
        if (entry.isIntersecting && id && !seen.has(id)) {
          seen.add(id);
          track('SECTION', 'VIEW', id);
        }
      }
    },
    { threshold: 0.35 }
  );
  root.querySelectorAll<HTMLElement>('[data-track]').forEach((element) => observer.observe(element));
  return () => observer.disconnect();
}
