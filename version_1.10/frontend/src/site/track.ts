/**
 * Visitor tracking for the 1.10 site. Every event is one row in
 * visitor_tracking through the existing API; the admin dashboard reads them back.
 *
 *   page      HOME, WORK, CASE_STUDY, ABOUT, HOBBIES, SYNCBOT, NOT_FOUND
 *   feature   what was used: SECTION, NAV, CTA, PROJECT, PROJECT_LINK, AGENT,
 *             CONTACT_FORM, SOCIAL, RESUME, ART_ITEM, GAMING_VIDEO, SCROLL_DEPTH,
 *             SESSION, FILTER
 *   activity  PAGE_VIEW, VIEW, CLICK, SUBMIT, ASK, SCROLL, LEAVE
 *   action    the detail: a section id, a project slug, a model, "50" (% scrolled)…
 *
 * Fire and forget: tracking never slows or breaks the page.
 */

import { synchronizeInfo } from '../lib/sync';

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

export function track(feature: Feature, activity: Activity, action: string, keepalive = false) {
  synchronizeInfo(page, feature, activity, action.slice(0, 250), keepalive);
}

/** Page view, scroll depth in quarters, and time spent when the visitor leaves. */
export function trackPage(next: PageTag, detail = 'VISIT'): () => void {
  setPage(next);
  track('FULL_PAGE', 'PAGE_VIEW', detail);
  const started = Date.now();
  const reached = new Set<number>();

  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return;
    const quarter = Math.floor((window.scrollY / max) * 4) * 25;
    for (const mark of [25, 50, 75, 100]) {
      if (quarter >= mark && !reached.has(mark)) {
        reached.add(mark);
        track('SCROLL_DEPTH', 'SCROLL', String(mark));
      }
    }
  };
  const leave = () => {
    const seconds = Math.round((Date.now() - started) / 1000);
    const bucket = seconds < 10 ? '<10s' : seconds < 30 ? '10-30s' : seconds < 60 ? '30-60s' : seconds < 180 ? '1-3m' : '3m+';
    track('SESSION', 'LEAVE', bucket, true);
  };
  const onHide = () => {
    if (document.visibilityState === 'hidden') leave();
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onHide);
  return () => {
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onHide);
    leave();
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
