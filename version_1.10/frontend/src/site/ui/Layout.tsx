import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePortfolio } from '../data/portfolio';
import { lockScroll, reducedMotion, reveal, scrollToTop, ScrollTrigger } from '../motion/motion';
import { mountStage, stage } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { nextTheme, setTheme, takeKeptScroll, THEMES, useTheme } from '../theme';
import { track, trackPage, trackSections, type PageTag } from '../track';
import { Icon, Mark, ThemeIcon } from './Icons';

/** The fixed particle canvas behind every page. */
export function StageCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return mountStage(ref.current, reducedMotion);
  }, []);
  return <canvas className="stage" ref={ref} aria-hidden="true" />;
}

/**
 * Everything a page needs once it has rendered: title, top of the page, the
 * reveals, the particle shape when the page has only one, and tracking.
 */
export function usePage(
  root: RefObject<HTMLElement | null>,
  options: { title: string; page: PageTag; detail?: string; pose?: Pose }
) {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    document.title = options.title;
    // A theme switch re-mounts the page: stay where the visitor was.
    const kept = takeKeptScroll();
    if (kept !== null) window.scrollTo(0, kept);
    else scrollToTop();
    if (options.pose) stage.go(options.pose);
    const element = root.current;
    if (!element) return;
    let undo = () => undefined as void;
    let alive = true;
    // Splitting text needs the real font metrics.
    void document.fonts.ready.then(() => {
      if (!alive) return;
      undo = reveal(element);
      ScrollTrigger.refresh();
    });
    const stopPage = trackPage(options.page, options.detail);
    const stopSections = trackSections(element);
    return () => {
      alive = false;
      undo();
      stopPage();
      stopSections();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}

const LINKS = [
  { to: '/work', label: 'Work' },
  { to: '/about', label: 'About' },
  { to: '/hobbies', label: 'Hobbies' },
  { to: '/#contact', label: 'Contact' },
];

/** One button, three looks: dark → classic → retro. */
export function ThemeButton() {
  const theme = useTheme();
  const next = nextTheme();
  const label = THEMES.find((item) => item.id === theme)?.label ?? 'Dark';
  const nextLabel = THEMES.find((item) => item.id === next)?.label ?? 'Dark';
  return (
    <button
      type="button"
      className="theme-button"
      onClick={() => {
        track('THEME', 'CLICK', `${theme.toUpperCase()}>${next.toUpperCase()}`);
        void setTheme(next);
      }}
      aria-label={`Look: ${label}. Switch to ${nextLabel}`}
      title={`${label} · switch to ${nextLabel}`}
    >
      <ThemeIcon theme={theme} />
    </button>
  );
}

/**
 * Between pages: a short cover-and-reveal in the current look. The new page
 * renders underneath at once; the overlay only hides the swap.
 */
export function PageTransition() {
  const { pathname } = useLocation();
  const theme = useTheme();
  const [run, setRun] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reducedMotion) return;
    setRun((value) => value + 1);
  }, [pathname]);
  if (!run) return null;
  const cells = theme === 'retro' ? Array.from({ length: 96 }, (_, i) => i) : [];
  return (
    <div key={run} className={`pt pt-${theme}`} aria-hidden="true">
      {theme === 'retro' &&
        cells.map((i) => <i key={i} style={{ ['--d' as string]: `${((i * 37) % 96) / 96}` }} />)}
      {theme === 'dark' && <span className="pt-line" />}
      {theme === 'classic' && <span className="pt-fold" />}
    </div>
  );
}

export function Nav() {
  const data = usePortfolio();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => lockScroll(open), [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav${scrolled ? ' is-scrolled' : ''}${open ? ' is-open' : ''}`}>
      {/* The logo alone, on its own corner panel, as on the earlier site. */}
      <span className="nav-corner" aria-hidden="true" />
      <Link to="/" className="nav-brand" aria-label={`${data.person.display_name}, home`} onClick={() => track('NAV', 'CLICK', 'HOME')}>
        <span className="nav-logo">
          <Mark size={64} />
        </span>
      </Link>
      <nav className="nav-links" aria-label="Main">
        {LINKS.map((link) =>
          link.to.includes('#') ? (
            <Link key={link.to} to={link.to} onClick={() => track('NAV', 'CLICK', link.label.toUpperCase())}>
              {link.label}
            </Link>
          ) : (
            <NavLink key={link.to} to={link.to} onClick={() => track('NAV', 'CLICK', link.label.toUpperCase())}>
              {link.label}
            </NavLink>
          )
        )}
      </nav>
      <ThemeButton />
      <button type="button" className="nav-menu" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
        <Icon name={open ? 'close' : 'menu'} size={22} />
      </button>
      {open &&
        /*
         * Rendered on <body>, not inside the bar: the scrolled bar has a
         * backdrop-filter, which makes it the box a fixed child is placed in,
         * so a sheet inside it shrank to the bar's 64px and the links spilled
         * over the page.
         */
        createPortal(
          <div className="nav-sheet" role="dialog" aria-modal="true" aria-label="Menu">
            <nav className="nav-sheet-links" aria-label="Menu">
              {[{ to: '/', label: 'Home' }, ...LINKS, { to: '/syncbot', label: 'SyncBot' }].map((link, index) => {
                const props = {
                  style: { ['--i' as string]: index },
                  onClick: () => {
                    setOpen(false);
                    track('NAV', 'CLICK', `MENU_${link.label.toUpperCase()}`);
                  },
                };
                const inner = (
                  <>
                    <span className="nav-sheet-num">{String(index + 1).padStart(2, '0')}</span>
                    <span className="nav-sheet-label">{link.label}</span>
                    <Icon name="arrow-up-right" size={20} />
                  </>
                );
                return link.to.includes('#') ? (
                  <Link key={link.to} to={link.to} {...props}>
                    {inner}
                  </Link>
                ) : (
                  <NavLink key={link.to} to={link.to} end {...props}>
                    {inner}
                  </NavLink>
                );
              })}
            </nav>
            <div className="nav-sheet-foot">
              <a href={`mailto:${data.contact.email}`} onClick={() => track('SOCIAL', 'CLICK', 'EMAIL_MENU')}>
                {data.contact.email}
              </a>
              <span>{data.person.location}</span>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}

export function Footer() {
  const data = usePortfolio();
  const { links } = data.person;
  const social = (name: string) => () => track('SOCIAL', 'CLICK', name.toUpperCase());
  return (
    <footer className="footer">
      <div className="footer-row">
        <div className="footer-brand">
          <Mark size={30} />
          <p>
            {data.positioning.headline}
            <br />
            <span>{data.person.location}</span>
          </p>
        </div>
        <nav className="footer-links" aria-label="Elsewhere">
          <a href={`mailto:${data.contact.email}`} onClick={social('email')}>Email</a>
          <a href={links.github} target="_blank" rel="noreferrer" onClick={social('github')}>GitHub</a>
          <a href={links.linkedin} target="_blank" rel="noreferrer" onClick={social('linkedin')}>LinkedIn</a>
          <a href={`/${data.person.resume}`} target="_blank" rel="noreferrer" onClick={() => track('RESUME', 'CLICK', 'FOOTER')}>Resume</a>
          <Link to="/hobbies#art">Art</Link>
          <Link to="/hobbies#gaming">Gaming</Link>
        </nav>
      </div>
      <div className="footer-base">
        <span>© {new Date().getFullYear()} {data.person.display_name}</span>
        <span>Designed and built by me, with a little help from SyncBot.</span>
      </div>
    </footer>
  );
}
