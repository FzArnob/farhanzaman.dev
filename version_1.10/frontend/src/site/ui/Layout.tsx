import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { openAgent } from '../agent/store';
import { usePortfolio } from '../data/portfolio';
import { lockScroll, reducedMotion, reveal, scrollToTop, ScrollTrigger } from '../motion/motion';
import { mountStage, stage } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { nextTheme, setTheme, takeKeptScroll, THEMES, useTheme } from '../theme';
import { track, trackPage, trackSections, type PageTag } from '../track';
import { BotMark, Icon, Mark, ThemeIcon } from './Icons';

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
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav${scrolled ? ' is-scrolled' : ''}${open ? ' is-open' : ''}`}>
      <Link to="/" className="nav-brand" onClick={() => track('NAV', 'CLICK', 'HOME')}>
        <Mark size={26} />
        <span>{data.person.display_name}</span>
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
      <button
        type="button"
        className="nav-ask"
        onClick={() => {
          track('NAV', 'CLICK', 'ASK_SYNCBOT');
          openAgent('panel');
        }}
      >
        <BotMark size={18} /> Ask SyncBot
      </button>
      <button type="button" className="nav-menu" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
        <Icon name={open ? 'close' : 'menu'} size={22} />
      </button>
      {open && (
        <div className="nav-sheet">
          {[{ to: '/', label: 'Home' }, ...LINKS, { to: '/syncbot', label: 'SyncBot' }].map((link, index) => (
            <Link key={link.to} to={link.to} style={{ ['--i' as string]: index }} onClick={() => track('NAV', 'CLICK', `MENU_${link.label.toUpperCase()}`)}>
              {link.label}
            </Link>
          ))}
        </div>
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
