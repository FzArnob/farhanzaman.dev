import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePortfolio } from '../data/portfolio';
import {
  cyclePreviewSpeed,
  getPreviewSpeed,
  lockScroll,
  onPreview,
  reducedMotion,
  reveal,
  scrollToTop,
  scrollToTopSmooth,
  ScrollTrigger,
  startPreview,
  stopPreview,
} from '../motion/motion';
import { mountStage, stage } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { baseOf, setTheme, takeKeptScroll, THEMES, themeInfo, useTheme, type Theme } from '../theme';
import { track, trackPage, trackSections, type PageTag } from '../track';
import { Icon, Mark, ThemeIcon } from './Icons';
import { useResumeDownload } from '../resume/useResume';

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
    stage.page(options.pose ?? null);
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

/**
 * Each look's own icon-button shape (.theme-button in themes.css and skins.css),
 * so its swatch in the picker is the button that look really draws.
 */
const BUTTON_SHAPE: Record<Theme, string> = {
  dark: '12px',
  classic: '0',
  retro: '0',
  blueprint: '0',
  neon: '12px',
  pcb: '4px',
  bauhaus: '0',
  aurora: '50%',
  anime: '14px',
  brutal: '0',
};

/** Whether a colour stands out enough on a background to draw an icon with (contrast 3:1). */
function readable(color: string, background: string): boolean {
  const lum = (hex: string) => {
    const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(color), lum(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05) >= 3;
}

/**
 * The look picker: the button shows the current look's icon; a click opens a
 * small panel of all ten looks, each a round button in that look's colour with
 * its icon and its name, the current one ringed and ticked. Any one can be
 * chosen from any other; choosing, clicking outside or Escape closes it.
 */
export function ThemeButton() {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const current = themeInfo(theme);

  // The panel is rendered on <body>: the nav's entrance animation and glass
  // would otherwise trap a fixed panel inside the 40px button on phones.
  // On wider screens it is placed under the button, from where the button is.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = box.current?.getBoundingClientRect();
      const panel = menu.current;
      if (!button || !panel) return;
      panel.style.setProperty('--menu-top', `${button.bottom + 12}px`);
      panel.style.setProperty('--menu-right', `${window.innerWidth - button.right}px`);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        box.current?.querySelector<HTMLButtonElement>('.theme-button')?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    // Start on the current look, so the arrow keys and Enter work at once.
    menu.current?.querySelector<HTMLButtonElement>('.is-on')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (next: Theme) => {
    setOpen(false);
    if (next === theme) return;
    track('THEME', 'CLICK', `${theme.toUpperCase()}>${next.toUpperCase()}`);
    void setTheme(next);
  };

  // The arrow keys move through the cards.
  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <div ref={box} className={`theme-picker${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="theme-button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Look: ${current.label}. Choose another`}
        title={`Look: ${current.label}`}
      >
        <ThemeIcon theme={theme} />
      </button>
      {open &&
        createPortal(
            <div ref={menu} className="theme-menu" role="menu" aria-label="Looks" onKeyDown={onMenuKey}>
              <p className="theme-menu-title">Choose a look</p>
              <div className="theme-grid">
                {THEMES.map((item) => {
                  const look = item.preview;
                  const on = item.id === theme;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={on}
                      className={on ? 'is-on' : ''}
                      onClick={() => choose(item.id)}
                    >
                      {/* The look's own background (gradients and patterns too), shape and border; its icon in its accent, or its text colour where the accent would not show. */}
                      <span
                        className="theme-swatch"
                        aria-hidden="true"
                        style={{
                          background: look.deco ? `${look.deco}, ${look.bg}` : look.bg,
                          color: readable(look.accent, look.bg) ? look.accent : look.fg,
                          borderRadius: BUTTON_SHAPE[item.id],
                          border: look.border ?? '1px solid rgba(127,127,127,.3)',
                        }}
                      >
                        <ThemeIcon theme={item.id} />
                      </span>
                      <span className="theme-name">
                        {item.label}
                        {on && <Icon name="check" size={12} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>,
          document.body
        )}
    </div>
  );
}

/** A rounded box traced from the top centre, clockwise, inset by half the stroke. */
function ringPath(w: number, h: number, radius: number, inset: number) {
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const r = Math.max(0, Math.min(radius - inset, (y1 - y0) / 2, (x1 - x0) / 2));
  return [
    `M ${w / 2} ${y0}`,
    `H ${x1 - r}`,
    `A ${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V ${y1 - r}`,
    `A ${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H ${x0 + r}`,
    `A ${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V ${y0 + r}`,
    `A ${r} ${r} 0 0 1 ${x0 + r} ${y0}`,
    'Z',
  ].join(' ');
}

/**
 * Beside the theme switch: play the page from top to bottom. While it plays,
 * the button widens to hold the stop and the pace (tap to step through the
 * speeds), and its own border fills in as the progress: from the top centre,
 * clockwise, all the way round at the bottom of the page. Leaving the page
 * stops it.
 */
export function PreviewControl() {
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(getPreviewSpeed);
  const box = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGSVGElement>(null);
  const run = useRef<SVGPathElement>(null);
  const { pathname } = useLocation();
  const theme = useTheme();

  useEffect(
    () =>
      onPreview(({ running: on, progress, speed: pace }) => {
        setRunning(on);
        setSpeed(pace);
        run.current?.style.setProperty('stroke-dasharray', `${(progress * 100).toFixed(2)} 100`);
      }),
    []
  );
  useEffect(() => stopPreview(), [pathname]);

  // The ring follows the box as it widens and narrows, corners and all
  // (each look rounds them differently, so a theme switch redraws it).
  useEffect(() => {
    const element = box.current;
    const svg = ring.current;
    if (!element || !svg) return;
    const draw = () => {
      const { width, height } = element.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const d = ringPath(width, height, radius, 1);
      svg.querySelectorAll('path').forEach((path) => path.setAttribute('d', d));
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [theme]);

  return (
    <div ref={box} className={`preview-ctl${running ? ' is-running' : ''}`}>
      <svg ref={ring} className="preview-ring" aria-hidden="true">
        <defs>
          <linearGradient id="preview-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--ring-a)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ring-b)' }} />
          </linearGradient>
        </defs>
        <path className="preview-ring-track" />
        <path ref={run} className="preview-ring-run" pathLength={100} />
      </svg>
      <button
        type="button"
        className="preview-toggle"
        onClick={() => {
          track('CTA', 'CLICK', running ? 'STOP_PREVIEW_NAV' : 'PREVIEW_NAV');
          if (running) stopPreview();
          else startPreview();
        }}
        aria-label={running ? 'Stop the preview' : 'Preview: play this page from top to bottom'}
        aria-pressed={running}
        title={running ? 'Stop preview' : 'Preview this page'}
      >
        <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
          {running ? (
            <rect x="6" y="6" width="12" height="12" rx="2.5" />
          ) : (
            <path d="M8.5 5.6v12.8a1.2 1.2 0 0 0 1.84 1.01l10.06-6.4a1.2 1.2 0 0 0 0-2.02L10.34 4.6A1.2 1.2 0 0 0 8.5 5.6z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        className="preview-rate"
        tabIndex={running ? 0 : -1}
        aria-hidden={!running}
        aria-label={`Preview speed ${speed}×, tap for the next speed`}
        title="Change the speed"
        onClick={() => track('CTA', 'CLICK', `PREVIEW_SPEED_${cyclePreviewSpeed()}`)}
      >
        {speed}×
      </button>
    </div>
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
  // The base look's cover, in the skin's colours (it reads the page's tokens).
  const base = baseOf(theme);
  const cells = base === 'retro' ? Array.from({ length: 96 }, (_, i) => i) : [];
  return (
    <div key={run} className={`pt pt-${base} pt-skin-${theme}`} aria-hidden="true">
      {base === 'retro' &&
        cells.map((i) => <i key={i} style={{ ['--d' as string]: `${((i * 37) % 96) / 96}` }} />)}
      {base === 'dark' && <span className="pt-line" />}
      {base === 'classic' && <span className="pt-fold" />}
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
      <PreviewControl />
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

/**
 * Back to the top: bottom left, mirroring SyncBot's button on the right (the
 * same line and the same centre). It shows once the page has scrolled most
 * of a screen, at half strength, and comes up fully when pointed at.
 */
export function ScrollTopButton() {
  const [shown, setShown] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight * 0.6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);
  // The full-page chat has its own scrolling.
  if (pathname === '/syncbot') return null;
  return (
    <button
      type="button"
      className={`scroll-top${shown ? ' is-shown' : ''}`}
      onClick={() => {
        track('CTA', 'CLICK', 'SCROLL_TOP');
        scrollToTopSmooth();
      }}
      aria-label="Back to the top"
      title="Back to the top"
      tabIndex={shown ? 0 : -1}
      aria-hidden={!shown}
    >
      <Icon name="arrow-up" size={20} />
    </button>
  );
}

export function Footer() {
  const data = usePortfolio();
  const onResume = useResumeDownload('FOOTER');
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
          <a href={`/${data.person.resume}`} target="_blank" rel="noreferrer" onClick={onResume}>Resume</a>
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
