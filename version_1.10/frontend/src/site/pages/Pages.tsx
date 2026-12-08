import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { GamingVideo } from '../../types/gaming';
import { loadGamingVideos, usePortfolio } from '../data/portfolio';
import { formatMonth, formatPeriod, isCurrent, newestFirst, type Portfolio } from '../data/types';
import { lockScroll, scrollToElement } from '../motion/motion';
import { pixelsPerUnit, stage, usePictureScene, useScene, worldAt } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { track } from '../track';
import { Icon } from '../ui/Icons';
import { usePage } from '../ui/Layout';

/* ------------------------------------------------------------- tool cloud */

const AGENT_GROUP = 'Coding agents';

/**
 * The coding agents' own logos (Simple Icons, CC0), drawn as masks so each
 * takes a colour: Claude in its own orange, the monochrome marks in the
 * page's text colour, so they read in every look.
 */
const AGENT_LOGOS: Record<string, { src: string; color: string }> = {
  'Claude Code': { src: '/view/static/svg/claude-code.svg', color: '#d97757' },
  Codex: { src: '/view/static/svg/codex.svg', color: 'var(--text)' },
  'GitHub Copilot': { src: '/view/static/svg/github-copilot.svg', color: 'var(--text)' },
};

type Tool = Portfolio['toolbox'][number];
interface Word extends Tool {
  tier: number;
}

/** "A, B, C and 2 more" */
function listOf(items: string[], max = 4) {
  if (items.length <= max) return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] ?? '';
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

/**
 * Everything I build with, as one cloud. A word's size is how much I've leaned
 * on it: projects it shipped in, plus years since I picked it up. Point at a
 * word and the tools I used alongside it light up, with the projects named
 * underneath; pick an area to see just that part of the stack. The coding
 * agents I work with sit apart, above it.
 */
function ToolCloud({ toolbox, projects }: { toolbox: Tool[]; projects: Portfolio['projects'] }) {
  const [area, setArea] = useState<string | null>(null);
  // A cloud word, or a coding agent above it: either lights up its company.
  const [focus, setFocus] = useState<Tool | null>(null);
  // Phones show the bigger words first; this opens the rest.
  const [all, setAll] = useState(false);

  const names = useMemo(() => new Map(projects.map((project) => [project.slug, project.name])), [projects]);
  const agents = toolbox.filter((tool) => tool.group === AGENT_GROUP);

  const { words, areas } = useMemo(() => {
    const year = new Date().getFullYear();
    const tools = toolbox.filter((tool) => tool.group !== AGENT_GROUP);
    const ranked = tools
      .map((tool) => ({ tool, score: tool.used_in.length + (tool.since ? (year - tool.since + 1) / 3 : 0) }))
      .sort((a, b) => b.score - a.score);
    const n = ranked.length;
    const sized: Word[] = ranked.map(({ tool }, i) => ({
      ...tool,
      tier: i < n * 0.07 ? 1 : i < n * 0.2 ? 2 : i < n * 0.42 ? 3 : i < n * 0.7 ? 4 : 5,
    }));
    // Biggest in the middle, smaller ones toward both ends, so the cloud has a centre.
    const placed: Word[] = [];
    sized.forEach((word, i) => (i % 2 ? placed.push(word) : placed.unshift(word)));
    const counts = new Map<string, number>();
    tools.forEach((tool) => counts.set(tool.group, (counts.get(tool.group) ?? 0) + 1));
    return { words: placed, areas: [...counts.entries()] };
  }, [toolbox]);

  const near = useMemo(() => {
    if (!focus) return new Set<string>();
    const mine = new Set(focus.used_in);
    return new Set(words.filter((word) => word !== focus && word.used_in.some((slug) => mine.has(slug))).map((word) => word.name));
  }, [focus, words]);

  const pick = (next: string | null) => {
    setArea(next);
    track('FILTER', 'CLICK', `TOOLS:${next ?? 'ALL'}`);
  };

  let note: ReactNode = 'Bigger means more projects and more years. Point at a word to see where I used it.';
  if (focus) {
    const used = focus.used_in.map((slug) => names.get(slug)).filter((name): name is string => !!name);
    note = (
      <>
        <b>{focus.name}</b>
        {focus.since && focus.group !== AGENT_GROUP ? ` · since ${focus.since}` : ''}
        {used.length ? ` · ${listOf(used)}` : ' · in my day-to-day work'}
      </>
    );
  } else if (area) {
    note = (
      <>
        <b>{area}</b> · {areas.find(([name]) => name === area)?.[1]} tools
      </>
    );
  }

  return (
    <>
      {agents.length > 0 && (
        <div className="coders" data-reveal>
          <span className="coders-label">Coding agents I work with</span>
          <div className="coders-list">
            {agents.map((agent, index) => {
              const logo = AGENT_LOGOS[agent.name];
              return (
                <span
                  key={agent.name}
                  className={`coder${focus === agent ? ' is-hot' : ''}`}
                  tabIndex={0}
                  style={{ ['--i' as string]: index, ['--brand' as string]: logo?.color ?? 'var(--signal)' }}
                  onPointerEnter={() => setFocus(agent)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={() => setFocus(agent)}
                  onBlur={() => setFocus(null)}
                >
                  <span className="coder-badge" aria-hidden="true">
                    {logo ? (
                      <i className="coder-logo" style={{ ['--logo' as string]: `url(${logo.src})` }} />
                    ) : (
                      <i className="coder-prompt">&gt;</i>
                    )}
                  </span>
                  <span className="coder-name">{agent.name}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
      <div className="tool-areas" role="group" aria-label="Show one area" data-reveal>
        <button type="button" className={area ? '' : 'is-on'} aria-pressed={!area} onClick={() => pick(null)}>
          All <small>{words.length}</small>
        </button>
        {areas.map(([name, count]) => (
          <button key={name} type="button" className={area === name ? 'is-on' : ''} aria-pressed={area === name} onClick={() => pick(area === name ? null : name)}>
            {name} <small>{count}</small>
          </button>
        ))}
      </div>
      <ul className={`cloud${all || area ? '' : ' is-short'}`} data-reveal onPointerLeave={() => setFocus(null)}>
        {words.map((word) => {
          const dim = (area && word.group !== area) || (focus && focus !== word && !near.has(word.name));
          const cls = [
            `t${word.tier}`,
            dim ? 'is-dim' : '',
            focus === word ? 'is-hot' : '',
            near.has(word.name) ? 'is-near' : '',
            area && word.group === area ? 'is-lit' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={word.name} className={word.tier >= 4 ? 'minor' : undefined}>
              <button
                type="button"
                className={cls}
                onPointerEnter={() => setFocus(word)}
                onFocus={() => setFocus(word)}
                onBlur={() => setFocus(null)}
                onClick={() => setFocus(word)}
              >
                {word.name}
              </button>
            </li>
          );
        })}
      </ul>
      {!all && !area && (
        <button type="button" className="cloud-more" onClick={() => setAll(true)}>
          Show all {words.length}
        </button>
      )}
      <p className="cloud-note" aria-live="polite">
        {note}
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ about */

/**
 * The portrait's place: the open column right of the intro and the story,
 * measured on the page, so it fills that gap on any screen. It stands upright
 * and still; the particles only draw it.
 */
function portraitPose(intro: HTMLElement | null): Omit<Pose, 'shape'> {
  const still = { spin: 0, scrollTurn: 0, dim: 1, flow: 'down', narrowScale: 0.85 } as const;
  if (!intro) return { ...still, x: 3.6, scale: 0.9 };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const text = Math.max(...[...intro.querySelectorAll('.lede, .about-text')].map((el) => el.getBoundingClientRect().right));
  const column = intro.querySelector('.wrap');
  const pad = column ? parseFloat(getComputedStyle(column).paddingRight) : 40;
  const edge = column ? column.getBoundingClientRect().right - pad : w - 60;
  const left = text + 48;
  const right = Math.min(w - 60, edge + 180);
  // Three quarters of the window tall; smaller only where the gap is too narrow
  // for that (the drawing is 0.72 as wide as it is tall).
  const height = Math.max(Math.min(h * 0.75, (right - left) / 0.72), 240);
  const centre = worldAt((left + right) / 2, h * 0.53);
  return { ...still, x: centre.x, y: centre.y, scale: height / (4.55 * pixelsPerUnit()) };
}
/*
 * The stair climb, as on the Home page: three steps per screen scrolled,
 * counted from the top of the page, so it carries on unbroken from one section
 * to the next; the climber brightens and evolves on the way up.
 */
/*
 * It stands in the open right side beside "How I work" and the career list,
 * measured on the page; the same spot for every section, so the climber walks
 * on without jumping. The stairs are about 0.95 of the window height wide at
 * scale 1 and 0.7 tall.
 */
function climbPose(page: HTMLElement | null, evolve: number, dim: number): Pose {
  const pose: Pose = { shape: 'ascent', rotY: -0.08, spin: 0, flow: 'up', dim, animate: { perScreen: 3, evolve } };
  if (!page) return { ...pose, x: 2.75, y: -0.05, scale: 0.92 };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const lists = [...page.querySelectorAll('.principles ol, .about-career .timeline')];
  const left = Math.max(...lists.map((el) => el.getBoundingClientRect().right)) + 56;
  const right = w - 90;
  const scale = Math.min(Math.max((right - left) / (0.95 * h), 0.5), 0.92);
  const centre = worldAt((left + right) / 2, h * 0.52);
  return { ...pose, x: centre.x, y: centre.y, scale };
}

export function AboutPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const principles = useRef<HTMLElement>(null);
  const career = useRef<HTMLElement>(null);
  const education = useRef<HTMLElement>(null);
  const tools = useRef<HTMLElement>(null);
  const { positioning: pos, person } = data;
  usePage(root, { title: `About · ${person.display_name}`, page: 'ABOUT' });
  // His portrait, drawn by the particles in the open space beside the story:
  // held still, facing the reader, until the story has scrolled away.
  usePictureScene(intro, 'portrait', `/${person.photo}`, () => portraitPose(intro.current));
  // A resized window moves the gap: the face follows it while it is showing.
  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (stage.pose?.shape === 'logo:portrait') stage.goPicture('portrait', `/${person.photo}`, portraitPose(intro.current));
      }, 250);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [person.photo]);
  // Then the climb from the Home page, moving with the scroll through "How I
  // work" and the career, until the tools. It takes over only once "How I
  // work" is well up the screen, when the story beside the face has gone.
  useScene(principles, () => climbPose(root.current, 0.5, 0.65), true, 'top 45%');
  useScene(career, () => climbPose(root.current, 1, 0.8));
  // Education keeps the climb going (a little dimmer behind its two lists),
  // so the stairs hold right up to the tools, and come straight back on the
  // way up instead of the tools' symbol lingering.
  useScene(education, () => climbPose(root.current, 1, 0.4));
  // The tools fill the width, so after the climb the particles just drift
  // round the edges of the screen, clear of the text, and draw nothing.
  useScene(tools, { shape: 'halo', x: 0, scale: 1, spin: 0, dim: 0.45, flow: 'out' });

  return (
    <main ref={root} className="page about">
      <div ref={intro}>
        <header className="wrap page-head" data-track="HEAD">
          <p className="kicker" data-reveal>About</p>
          <h1 data-split="chars">Hi, I'm {person.first_name}.</h1>
          <p className="lede" data-reveal>{pos.intro}</p>
        </header>

        <section className="wrap about-story" data-track="STORY">
          <div className="about-text">
            {pos.about.map((paragraph, index) => (
              <p key={index} data-split="lines">
                {paragraph}
              </p>
            ))}
          </div>
        </section>
      </div>

      <section ref={principles} className="wrap principles" data-track="PRINCIPLES">
        <p className="kicker" data-reveal>How I work</p>
        <ol>
          {pos.principles.map((item, index) => (
            <li key={item.title} data-reveal>
              <span>0{index + 1}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section ref={career} className="wrap about-career" data-track="CAREER">
        <p className="kicker" data-reveal>Career</p>
        <ol className="timeline timeline-full">
          {newestFirst(data.career).map((role) => (
            <li key={role.org} data-reveal>
              <span className={`timeline-when${isCurrent(role.period) ? ' is-current' : ' is-past'}`}>
                {formatPeriod(role.period)}
                <small>{role.type}</small>
              </span>
              <div>
                <h3>
                  {role.title} <span>· {role.url ? <a href={role.url} target="_blank" rel="noreferrer">{role.org}</a> : role.org}</span>
                </h3>
                {role.line && <p>{role.line}</p>}
                {role.points.length > 0 && (
                  <ul>
                    {role.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                )}
                {role.projects.length > 0 && (
                  <div className="chips">
                    {role.projects.map((slug) => {
                      const project = data.projects.find((item) => item.slug === slug);
                      return project ? (
                        <Link key={slug} to={`/work/${slug}`} className="chip">
                          {project.name}
                        </Link>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section ref={education} className="wrap about-grid" data-track="EDUCATION">
        <div>
          <p className="kicker" data-reveal>Education</p>
          <ul className="plain-list">
            {data.education.map((item) => (
              <li key={item.degree} data-reveal>
                <b>{item.degree}</b>
                <span>
                  {item.school} · {formatPeriod(item.period)}
                </span>
                {item.note && <small>{item.note}</small>}
              </li>
            ))}
          </ul>
          {data.research.map((item) => (
            <div key={item.title} className="research" data-reveal>
              <p className="kicker">Research · {item.year}</p>
              <h3>{item.title}</h3>
              <p>{item.line}</p>
              {item.links.source && (
                <a href={item.links.source} target="_blank" rel="noreferrer">
                  Source <Icon name="arrow-up-right" size={14} />
                </a>
              )}
            </div>
          ))}
        </div>
        <div>
          <p className="kicker" data-reveal>Certifications</p>
          <ul className="plain-list">
            {data.certifications.map((item) => (
              <li key={item.name} data-reveal>
                <b>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.name}</a> : item.name}</b>
                <span>
                  {item.issuer} · {formatMonth(item.date)}
                </span>
              </li>
            ))}
          </ul>
          <p className="kicker" data-reveal>Problem solving</p>
          <p className="muted" data-reveal>{data.problem_solving.line}</p>
          <div className="chips" data-reveal>
            {data.problem_solving.profiles.map((profile) => (
              <a key={profile.site} className="chip" href={profile.url} target="_blank" rel="noreferrer">
                {profile.site}
              </a>
            ))}
          </div>
          <p className="kicker" data-reveal>Along the way</p>
          <ul className="plain-list">
            {data.activities.map((item) => (
              <li key={item.text} data-reveal>
                <span>
                  {item.year} · {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section ref={tools} className="wrap tools" data-track="TOOLBOX">
        <div className="tools-head">
          <p className="kicker" data-reveal>Tools and technologies</p>
          <h2 data-split="words">What I build with.</h2>
        </div>
        <ToolCloud toolbox={data.toolbox} projects={data.projects} />
        <div className="about-cta" data-reveal>
          <a className="btn btn-solid" href={`/${person.resume}`} target="_blank" rel="noreferrer" onClick={() => track('RESUME', 'CLICK', 'ABOUT')}>
            Resume <Icon name="download" size={16} />
          </a>
          <Link className="btn btn-ghost" to="/#contact">
            Get in touch <Icon name="arrow" size={16} />
          </Link>
        </div>
      </section>
    </main>
  );
}

/* ---------------------------------------------------------------- hobbies */

/** Art and gaming on one page: what I make and play when I'm not building. */
export function HobbiesPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const artRef = useRef<HTMLElement>(null);
  const gameRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [videos, setVideos] = useState<GamingVideo[]>([]);
  const [sort, setSort] = useState<'new' | 'top'>('new');
  const items = data.art.items;
  usePage(root, {
    title: `Hobbies · ${data.person.display_name}`,
    page: 'HOBBIES',
    pose: { shape: 'gamepad', x: 3, y: 0.4, scale: 0.65, rotX: -0.35, rotY: -0.4, spin: 0, dim: 0.75, flow: 'out' },
  });
  useScene(artRef, { shape: 'wave', x: 0, y: -1.6, scale: 1.1, rotX: 0.55, spin: 0.05, dim: 0.55, flow: 'left', view: [0, 1, 0] });
  useScene(gameRef, { shape: 'gamepad', x: 3, scale: 0.7, rotX: -0.3, rotY: -0.45, spin: 0, scrollTurn: 0.8, flow: 'right' });

  useEffect(() => {
    loadGamingVideos()
      .then((value) => setVideos(value.pages.flatMap((page) => page.videos)))
      .catch(() => setVideos([]));
  }, []);

  useEffect(() => {
    lockScroll(open !== null);
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
      if (event.key === 'ArrowRight') setOpen((index) => (index === null ? null : (index + 1) % items.length));
      if (event.key === 'ArrowLeft') setOpen((index) => (index === null ? null : (index - 1 + items.length) % items.length));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      lockScroll(false);
    };
  }, [open, items.length]);

  const sorted = useMemo(
    () =>
      [...videos].sort((a, b) =>
        sort === 'top' ? b.video_view_count - a.video_view_count : b.video_publishTime.localeCompare(a.video_publishTime)
      ),
    [videos, sort]
  );
  const views = videos.reduce((sum, video) => sum + video.video_view_count, 0) || data.gaming.stats.views;
  const media = [...new Set(items.map((item) => item.medium))];

  return (
    <main ref={root} className="page hobbies">
      <header className="wrap page-head" data-track="HEAD">
        <p className="kicker" data-reveal>Hobbies</p>
        <h1 data-split="chars">Away from the keyboard.</h1>
        <p className="lede" data-reveal>
          I draw, paint and take photos, and I play Valorant on a channel of my own. Different tools, same habit: keep going until it looks right.
        </p>
        <nav className="hobby-tabs" data-reveal aria-label="Hobbies">
          <a href="#art" onClick={(event) => { event.preventDefault(); scrollToElement('#art'); track('NAV', 'CLICK', 'HOBBY_ART'); }}>
            <b>{items.length}</b> artworks
          </a>
          <a href="#gaming" onClick={(event) => { event.preventDefault(); scrollToElement('#gaming'); track('NAV', 'CLICK', 'HOBBY_GAMING'); }}>
            <b>{(videos.length || data.gaming.stats.videos).toLocaleString('en')}</b> gaming videos
          </a>
        </nav>
      </header>

      <section ref={artRef} id="art" className="hobby-part" data-track="ART">
        <div className="wrap hobby-head">
          <h2 data-split="words">Art</h2>
          <p className="muted" data-reveal>{media.join(' · ')}</p>
        </div>
        <div className="wrap masonry">
          {items.map((item, index) => (
            <button
              key={item.title}
              type="button"
              className="masonry-item"
              data-reveal
              onClick={() => {
                setOpen(index);
                track('ART_ITEM', 'CLICK', item.title);
              }}
            >
              <img src={item.thumb} alt={item.title} loading="lazy" />
              <span>
                {item.title}
                <small>{item.medium}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section ref={gameRef} id="gaming" className="hobby-part" data-track="GAMING">
        <div className="wrap hobby-head">
          <h2 data-split="words">{data.gaming.channel}</h2>
          <p className="lede" data-reveal>{data.gaming.line}</p>
          <div className="gaming-stats" data-reveal="stagger">
            <div>
              <b>{videos.length || data.gaming.stats.videos}</b>
              <span>videos</span>
            </div>
            <div>
              <b>{views.toLocaleString('en')}</b>
              <span>views</span>
            </div>
            <a className="btn btn-solid" href={data.gaming.url} target="_blank" rel="noreferrer" onClick={() => track('SOCIAL', 'CLICK', 'YOUTUBE_GAMING')}>
              <Icon name="play" size={14} /> Watch on YouTube
            </a>
          </div>
          <div className="filters" data-reveal>
            {(['new', 'top'] as const).map((id) => (
              <button key={id} type="button" className={sort === id ? 'is-on' : ''} onClick={() => { setSort(id); track('FILTER', 'CLICK', `GAMING_${id.toUpperCase()}`); }}>
                {id === 'new' ? 'Newest' : 'Most watched'}
              </button>
            ))}
          </div>
        </div>
        <div className="wrap videos">
          {sorted.map((video) => (
            <a
              key={video.video_url}
              href={video.video_url}
              target="_blank"
              rel="noreferrer"
              className="video"
              onClick={() => track('GAMING_VIDEO', 'CLICK', video.video_title)}
            >
              <span className="video-thumb">
                <img src={video.video_thumbnail} alt="" loading="lazy" />
                <i>
                  <Icon name="play" size={16} />
                </i>
              </span>
              <span className="video-title">{video.video_title}</span>
              <span className="video-meta">
                {video.video_view_count.toLocaleString('en')} views ·{' '}
                {new Date(video.video_publishTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </a>
          ))}
        </div>
      </section>

      {open !== null && (
        <div className="lightbox" role="dialog" aria-label={items[open].title} onClick={() => setOpen(null)}>
          <img src={items[open].image} alt={items[open].title} onClick={(event) => event.stopPropagation()} />
          <p>
            {items[open].title} <small>{items[open].medium}</small>
          </p>
          <button type="button" className="lightbox-x" aria-label="Close">
            <Icon name="close" size={22} />
          </button>
        </div>
      )}
    </main>
  );
}

/* ---------------------------------------------------------------- syncbot */

export function SyncBotPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  usePage(root, {
    title: `SyncBot · ${data.person.display_name}`,
    page: 'SYNCBOT',
    pose: { shape: 'chat', x: 0, scale: 1.1, spin: 0, dim: 0.35, flow: 'out' },
  });
  // The agent itself renders full screen over this page.
  return <main ref={root} className="page syncbot-page" />;
}

/* -------------------------------------------------------------- not found */

export function NotFoundPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  usePage(root, {
    title: `Lost signal · ${data.person.display_name}`,
    page: 'NOT_FOUND',
    detail: window.location.pathname,
    pose: { shape: 'scatter', x: 0, scale: 1, spin: 0.08, dim: 0.8, flow: 'out' },
  });
  return (
    <main ref={root} className="page lost">
      <div className="wrap lost-inner">
        <p className="kicker" data-reveal>404 · lost signal</p>
        <h1 data-split="chars">This page drifted away.</h1>
        <p className="lede" data-reveal>The link may be old, or mistyped. Everything else is still here.</p>
        <div className="hero-actions" data-reveal>
          <Link to="/" className="btn btn-solid">
            Back home <Icon name="arrow" size={16} />
          </Link>
          <Link to="/work" className="btn btn-ghost">
            See the work
          </Link>
        </div>
      </div>
    </main>
  );
}
