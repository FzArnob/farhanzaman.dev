import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { GamingVideo } from '../../types/gaming';
import { loadGamingVideos, usePortfolio } from '../data/portfolio';
import { formatMonth, formatPeriod } from '../data/types';
import { lockScroll, scrollToElement } from '../motion/motion';
import { useScene } from '../stage/director';
import { track } from '../track';
import { Icon, Mark } from '../ui/Icons';
import { usePage } from '../ui/Layout';

/* ------------------------------------------------------------------ about */

export function AboutPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const career = useRef<HTMLElement>(null);
  const tools = useRef<HTMLElement>(null);
  const { positioning: pos, person } = data;
  usePage(root, {
    title: `About · ${person.display_name}`,
    page: 'ABOUT',
    pose: { shape: 'chip', x: 3.2, scale: 0.8, rotX: -0.55, rotY: -0.35, spin: 0.08, dim: 0.55, flow: 'out' },
  });
  useScene(career, { shape: 'commits', x: 3, scale: 0.85, rotY: -0.3, spin: 0, scrollTurn: 0.9, flow: 'down' });
  useScene(tools, { shape: 'code', x: 3, scale: 0.75, rotY: -0.4, spin: 0, scrollTurn: 0.9, flow: 'out' });

  const groups = useMemo(() => {
    const map = new Map<string, typeof data.toolbox>();
    data.toolbox.forEach((tool) => map.set(tool.group, [...(map.get(tool.group) ?? []), tool]));
    return [...map.entries()];
  }, [data.toolbox]);

  return (
    <main ref={root} className="page about">
      <header className="wrap page-head" data-track="HEAD">
        <p className="kicker" data-reveal>About</p>
        <h1 data-split="chars">Hi, I'm {person.first_name}.</h1>
        <p className="lede" data-reveal>{pos.intro}</p>
      </header>

      <section className="wrap about-story" data-track="STORY">
        <figure className="portrait" data-reveal>
          <img src={`/${person.photo}`} alt={person.display_name} />
          <figcaption>
            <Mark size={18} /> {person.display_name} · {person.location}
          </figcaption>
        </figure>
        <div className="about-text">
          {pos.about.map((paragraph, index) => (
            <p key={index} data-split="lines">
              {paragraph}
            </p>
          ))}
        </div>
      </section>

      <section className="wrap principles" data-track="PRINCIPLES">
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
          {data.career.map((role) => (
            <li key={role.org} data-reveal>
              <span className="timeline-when">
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

      <section className="wrap about-grid" data-track="EDUCATION">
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

      <section ref={tools} className="wrap toolbox" data-track="TOOLBOX">
        <p className="kicker" data-reveal>Toolbox · {data.toolbox.length}</p>
        <div className="toolbox-groups">
          {groups.map(([group, items]) => (
            <div key={group} className="toolbox-group" data-reveal>
              <h3>{group}</h3>
              <p>
                {items.map((tool, index) => (
                  <span key={tool.name} title={`Since ${tool.since}`}>
                    {tool.name}
                    <small>{tool.since}</small>
                    {index < items.length - 1 ? ' ' : ''}
                  </span>
                ))}
              </p>
            </div>
          ))}
        </div>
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
