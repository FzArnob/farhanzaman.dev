import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { openAgent } from '../agent/store';
import { usePortfolio } from '../data/portfolio';
import { formatPeriod, yearOf, type GroupId, type Project } from '../data/types';
import { gsap, isPreviewing, reducedMotion, scrollToElement } from '../motion/motion';
import { stage, useProjectScene, worldAt } from '../stage/director';
import { track } from '../track';
import { BotMark, Icon } from '../ui/Icons';
import { usePage } from '../ui/Layout';
import { PhotoViewer } from '../ui/PhotoViewer';

/** Client work first, then my own tools and models, then products, then the early years. */
const ORDER: GroupId[] = ['client-work', 'living-tools', 'models-agents', 'products', 'archive'];

/** Newest first: by start date, the ongoing ones ahead of finished ones from the same month. */
function newestFirst(a: Project, b: Project) {
  const start = b.period.start.localeCompare(a.period.start);
  if (start !== 0) return start;
  return (a.period.end === null ? 0 : 1) - (b.period.end === null ? 0 : 1);
}

function sorted(data: ReturnType<typeof usePortfolio>, group: GroupId): Project[] {
  return data.projects.filter((p) => p.group === group).sort(newestFirst);
}

/* ------------------------------------------------------------- the index */

/** The logo beside the list, in the right-hand column. */
const INDEX_LOGO = { x: 3.9, y: 0.05, scale: 0.54, rotY: -0.2, spin: 0, scrollTurn: 0.3, flow: 'left' } as const;

/**
 * Centred in the open space right of the list (up to about 520px of it), as
 * measured now. The caption below it follows through --logo-x.
 */
function indexLogo(list: HTMLElement | null, page: HTMLElement | null) {
  const w = window.innerWidth;
  const edge = list?.querySelector('.rows')?.getBoundingClientRect().right;
  if (!edge) return INDEX_LOGO;
  const centre = (edge + Math.min(w - 40, edge + 520)) / 2;
  page?.style.setProperty('--logo-x', `${Math.round(centre)}px`);
  return { ...INDEX_LOGO, x: worldAt(centre, window.innerHeight / 2).x };
}

export function WorkPage() {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<GroupId | 'all'>('all');
  const [active, setActive] = useState<Project | null>(null);
  // The project whose logo the particles are forming: the caption names this
  // one, so it never sits under a different project's logo.
  const [logo, setLogo] = useState<Project | null>(null);
  const hovering = useRef(false);
  usePage(root, { title: `Work · ${data.person.display_name}`, page: 'WORK' });

  const groups = filter === 'all' ? ORDER : [filter];
  const shown = useMemo(() => groups.flatMap((g) => sorted(data, g)), [data, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * The particles form the logo of the project you point at, or of the row
   * on the middle line of the screen. The row lights up at once; the logo
   * follows once that row has held the middle for a moment, so rows that
   * only flick past (a fast scroll, a preview) don't each start a morph that
   * the next one cuts off: the particles flow from one settled logo to the next.
   */
  const formed = useRef<string | null>(null);
  const settle = useRef(0);
  const naming = useRef(0);
  const show = (project: Project | null, wait = 0) => {
    if (!project) return;
    setActive(project);
    window.clearTimeout(settle.current);
    if (formed.current === project.slug) return;
    const form = () => {
      formed.current = project.slug;
      window.clearTimeout(naming.current);
      // The caption changes halfway through the morph, as the new logo takes over.
      stage.goProject(project.slug, indexLogo(list.current, root.current), 1000, () => {
        window.clearTimeout(naming.current);
        naming.current = window.setTimeout(() => setLogo(project), 450);
      });
    };
    if (wait > 0) settle.current = window.setTimeout(form, wait);
    else form();
  };
  useEffect(() => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-slug]') ?? [])];
    if (!rows.length) return;
    const bySlug = new Map(shown.map((p) => [p.slug, p]));
    formed.current = null;
    show(shown[0] ?? null);
    // Every logo in the list sampled up front, so none is late to its row.
    const stopPreload = stage.preloadProjects(shown.map((p) => p.slug));

    /*
     * One rule, no ties: the row the middle line runs through. Between rows
     * (a gap, a group's heading) the last one stays. Comparing only the rows
     * that had just changed, as before, let the outgoing and incoming rows
     * take turns, and the logo flicked between them at every crossing.
     */
    let centred: string | null = null;
    const pick = () => {
      // A pointer left resting on the list doesn't steer a preview.
      if (hovering.current && !isPreviewing()) return;
      const middle = window.innerHeight / 2;
      const row = rows.find((element) => {
        const box = element.getBoundingClientRect();
        return box.top <= middle && box.bottom > middle;
      });
      const slug = row?.dataset.slug ?? null;
      if (!slug || slug === centred) return;
      centred = slug;
      show(bySlug.get(slug) ?? null, 180);
    };

    // Past the end of the list the logo has nothing left to name: it dissolves
    // into a loose drift round the edges and its caption goes, so neither
    // meets the footer. Back up into the list, the row in the middle brings
    // its logo back.
    let gone = false;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const past = (list.current?.getBoundingClientRect().bottom ?? Infinity) < window.innerHeight * 0.5;
        if (past !== gone) {
          gone = past;
          if (past) {
            hovering.current = false;
            window.clearTimeout(settle.current);
            window.clearTimeout(naming.current);
            formed.current = null;
            centred = null;
            setActive(null);
            setLogo(null);
            stage.go({ shape: 'halo', x: 0, scale: 1, spin: 0, dim: 0.45, flow: 'out' });
          }
        }
        if (!past) pick();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      stopPreload();
      cancelAnimationFrame(frame);
      window.clearTimeout(settle.current);
      window.clearTimeout(naming.current);
      window.removeEventListener('scroll', onScroll);
    };
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (reducedMotion || !list.current) return;
    const rows = list.current.querySelectorAll('.row, .group-head');
    const tween = gsap.from(rows, { y: 20, autoAlpha: 0, duration: 0.6, stagger: 0.025, ease: 'power3.out' });
    return () => {
      tween.kill();
      gsap.set(rows, { clearProps: 'all' });
    };
  }, [filter]);

  return (
    <main ref={root} className="page work-index with-aside">
      <header className="wrap page-head" data-track="HEAD">
        <p className="kicker" data-reveal>Work</p>
        <h1 data-split="chars">Everything I've built.</h1>
        <p className="lede" data-reveal>
          {data.projects.length} projects: systems for clients, AI tools that check their own work, models and agents, and the products I
          released along the way. Newest first.
        </p>
        <div className="filters" role="tablist" data-reveal>
          {(['all', ...ORDER] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={filter === id ? 'is-on' : ''}
              onClick={() => {
                setFilter(id);
                track('FILTER', 'CLICK', id.toUpperCase());
              }}
            >
              {id === 'all' ? 'All' : data.meta.groups[id].title}
              <small>{id === 'all' ? data.projects.length : data.projects.filter((p) => p.group === id).length}</small>
            </button>
          ))}
        </div>
      </header>

      <div className="wrap" ref={list}>
        {groups.map((group) => (
          <section key={group} className="group" data-track={`GROUP_${group.toUpperCase()}`}>
            <div className="group-head">
              <h2>{data.meta.groups[group].title}</h2>
              <p>{data.meta.groups[group].line}</p>
            </div>
            <ul className="rows">
              {sorted(data, group).map((project) => (
                <li key={project.slug} data-slug={project.slug}>
                  <Link
                    to={`/work/${project.slug}`}
                    className={`row${active?.slug === project.slug ? ' is-active' : ''}`}
                    onMouseEnter={() => {
                      // Rows sliding under a resting pointer during a preview don't count.
                      if (isPreviewing()) return;
                      hovering.current = true;
                      show(project);
                    }}
                    onMouseLeave={() => (hovering.current = false)}
                    onFocus={() => show(project)}
                    onClick={() => track('PROJECT', 'CLICK', `INDEX:${project.slug}`)}
                  >
                    <span className="row-n">{yearOf(project)}</span>
                    <span className="row-main">
                      <span className="row-name">
                        {project.name}
                        {project.featured && <i className="row-star" title="Featured" />}
                      </span>
                      <span className="row-tag">{project.tagline}</span>
                    </span>
                    <Icon name="arrow-up-right" size={22} className="row-go" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {logo && (
        <aside key={logo.slug} className="logo-caption" aria-live="polite">
          <b>{logo.name}</b>
          <span>
            {logo.kind} · {formatPeriod(logo.period)}
          </span>
        </aside>
      )}
    </main>
  );
}

/* ------------------------------------------------------------ case study */

/** A video link as something a page can play: an embed for Vimeo and YouTube, a file otherwise. */
function playable(url: string): { embed: string } | { file: string } {
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { embed: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` };
  const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  if (youtube) return { embed: `https://www.youtube-nocookie.com/embed/${youtube[1]}` };
  return { file: url };
}

/**
 * The project's video and screenshots (media.video, media.images). Click a
 * picture to open it in the photo viewer (zoom, pan, swipe, thumbnails).
 */
function CaseGallery({ project }: { project: Project }) {
  const images = project.media.images ?? [];
  const video = project.media.video ? playable(project.media.video) : null;
  const [open, setOpen] = useState<number | null>(null);

  if (!images.length && !video) return null;

  return (
    <section id="gallery" className="case-block" data-track="GALLERY">
      <h2 className="case-h" data-reveal>
        Gallery
      </h2>
      {video && (
        <div className="case-video" data-reveal>
          {'embed' in video ? (
            <iframe
              src={video.embed}
              title={`${project.name}: video`}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              loading="lazy"
            />
          ) : (
            <video src={video.file} controls preload="metadata" playsInline />
          )}
        </div>
      )}
      {images.length > 0 && (
        <div className="case-shots" data-reveal="row">
          {images.map((src, index) => (
            <button
              key={src}
              type="button"
              className="case-shot"
              onClick={() => {
                setOpen(index);
                track('PROJECT', 'CLICK', `GALLERY:${project.slug}:${index + 1}`);
              }}
              aria-label={`Open picture ${index + 1} of ${images.length}`}
            >
              <img src={src} alt={`${project.name}, picture ${index + 1}`} loading="lazy" referrerPolicy="no-referrer" />
            </button>
          ))}
        </div>
      )}
      {open !== null && (
        <PhotoViewer
          photos={images.map((src, index) => ({ src, title: project.name, caption: `picture ${index + 1}` }))}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          noReferrer
        />
      )}
    </section>
  );
}

export function CaseStudyPage() {
  const { slug } = useParams();
  const data = usePortfolio();
  const project = data.projects.find((item) => item.slug === slug);
  if (!project) return <Navigate to="/work" replace />;
  return <CaseStudy key={project.slug} project={project} />;
}

function stackRows(stack: Project['stack']): [string, string[]][] {
  return Array.isArray(stack) ? [['Stack', stack]] : Object.entries(stack);
}

/** What SyncBot offers to answer about one project; nothing is sent until the visitor picks. */
function projectQuestions(project: Project, first: string): string[] {
  const name = project.name;
  return [
    `What problem does ${name} solve?`,
    `How did ${first} build ${name}?`,
    project.ai ? `How does ${name} use AI?` : `Which technologies does ${name} use?`,
    `What was ${first}'s role on ${name}?`,
    ...(project.challenges?.length ? [`What was the hardest part of ${name}?`] : []),
    ...(project.results?.length ? [`What results did ${name} deliver?`] : []),
  ];
}

function CaseStudy({ project }: { project: Project }) {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState('');
  const pills = useRef<HTMLDivElement>(null);
  const group = data.meta.groups[project.group];

  usePage(root, { title: `${project.name} · ${data.person.display_name}`, page: 'CASE_STUDY', detail: project.slug });
  useProjectScene(root, project.slug);

  const all = ORDER.flatMap((g) => sorted(data, g));
  const next = all[(all.findIndex((item) => item.slug === project.slug) + 1) % all.length];
  const links = Object.entries(project.links).filter(([, url]) => !!url) as [string, string][];
  const linkLabel: Record<string, string> = { live: 'Open it', source: 'Source', download: 'Download', video: 'Watch' };

  const meta: [string, string][] = [
    ['Role', project.role],
    ['When', formatPeriod(project.period)],
    ['Status', project.status],
  ];
  if (project.client) meta.push(['For', `${project.client.name}${project.client.via ? `, via ${project.client.via}` : ''}`]);
  if (project.team) meta.push(['Team', project.team]);

  // Only the sections this project has, in reading order.
  const sections = [
    project.story && ['story', 'Story'],
    ['what', 'What it is'],
    (project.media.images?.length || project.media.video) && ['gallery', 'Gallery'],
    project.features?.length && ['does', 'What it does'],
    project.contributions?.length && ['built', 'What I built'],
    (project.architecture?.length || project.ai || project.loop) && ['how', 'How it works'],
    ['stack', 'Built with'],
    project.results?.length && ['results', 'Results'],
  ].filter(Boolean) as [string, string][];

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent((e.target as HTMLElement).id)),
      { rootMargin: '-40% 0px -55% 0px' }
    );
    sections.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [project.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a narrow screen the capsule scrolls sideways: keep the current tab in it.
  useEffect(() => {
    const box = pills.current;
    const tab = box?.querySelector<HTMLElement>('.is-on');
    if (!box || !tab || box.scrollWidth <= box.clientWidth) return;
    const at = tab.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    const left = at - (box.clientWidth - tab.offsetWidth) / 2;
    box.scrollTo({ left: Math.max(0, left), behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [current]);

  const goTo = (id: string) => {
    scrollToElement(`#${id}`);
    track('NAV', 'CLICK', `CASE_${id.toUpperCase()}`);
  };

  return (
    <main ref={root} className="page case with-aside">
      <section className="case-top" data-track="TOP">
        <div className="wrap">
          <Link to="/work" className="back" onClick={() => track('NAV', 'CLICK', 'BACK_TO_WORK')}>
            <Icon name="arrow-left" size={16} /> {group.title}
          </Link>
          <h1 data-split="chars">
            {project.name}
            {project.name_local && <span className="case-local"> {project.name_local}</span>}
          </h1>
          <p className="case-tagline" data-split="lines">
            {project.tagline}
          </p>
          <dl className="case-meta" data-reveal="stagger">
            {meta.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="case-actions" data-reveal>
            <button type="button" className="btn btn-solid" onClick={() => goTo(sections[0][0])}>
              See all details <Icon name="chevron" size={16} />
            </button>
            {links.map(([kind, url]) => (
              <a
                key={kind}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost"
                onClick={() => track('PROJECT_LINK', 'CLICK', `${project.slug}:${kind}`)}
              >
                {linkLabel[kind] ?? kind} <Icon name="arrow-up-right" size={15} />
              </a>
            ))}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                track('AGENT', 'CLICK', `ASK_PROJECT:${project.slug}`);
                openAgent('panel', { topic: project.name, questions: projectQuestions(project, data.person.first_name) });
              }}
            >
              <BotMark size={18} /> Ask SyncBot
            </button>
          </div>
          {project.visibility !== 'public' && (
            <p className="case-note" data-reveal>
              {project.visibility === 'client' ? 'Client work under confidentiality: no source code is shared.' : 'A private project: the source is not public.'}
            </p>
          )}
        </div>
      </section>

      <nav className="case-index" aria-label="On this page">
        <div className="wrap">
          <div ref={pills} className="case-index-pills">
            {sections.map(([id, label]) => (
              <button key={id} type="button" className={current === id ? 'is-on' : ''} onClick={() => goTo(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <div className="wrap case-flow">
        {project.story && (
          <section id="story" className="case-block" data-track="STORY">
            <h2 className="case-h" data-reveal>The story</h2>
            <div className="story-grid">
              {(
                [
                  ['The problem', project.story.problem],
                  ["Who it's for", project.story.people],
                  ['How I approached it', project.story.approach],
                ] as const
              ).map(([title, text], index) => (
                <div key={title} className="story-cell" data-reveal data-delay={index * 0.08}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="what" className="case-block" data-track="SUMMARY">
          <h2 className="case-h" data-reveal>What it is</h2>
          <p className="case-lede" data-reveal>{project.summary}</p>
        </section>

        <CaseGallery project={project} />

        {project.features && project.features.length > 0 && (
          <section id="does" className="case-block" data-track="FEATURES">
            <h2 className="case-h" data-reveal>What it does</h2>
            <ul className="feature-list" data-reveal="stagger">
              {project.features.map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
          </section>
        )}

        {project.contributions && project.contributions.length > 0 && (
          <section id="built" className="case-block" data-track="BUILT">
            <h2 className="case-h" data-reveal>What I built</h2>
            <div className="built-list">
              {project.contributions.map((item) => (
                <div key={item.title} className="built-item" data-reveal>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {(project.architecture?.length || project.ai || project.loop) && (
          <section id="how" className="case-block" data-track="ARCHITECTURE">
            <h2 className="case-h" data-reveal>How it works</h2>
            {project.architecture && project.architecture.length > 0 && (
              <div className="arch-list">
                {project.architecture.map((item) => (
                  <div key={item.part} className="arch-row" data-reveal>
                    <b>{item.part}</b>
                    <span>{item.detail}</span>
                  </div>
                ))}
              </div>
            )}
            {project.ai && (
              <p className="case-line" data-reveal>
                <b>AI inside.</b> {project.ai.does} <span className="muted">({project.ai.models.join(', ')})</span>
              </p>
            )}
            {project.loop && (
              <div className="loop-row" data-reveal="stagger">
                {(['plan', 'make', 'look', 'fix'] as const).map((step) => (
                  <div key={step}>
                    <b>{step}</b>
                    <p>{project.loop![step]}</p>
                  </div>
                ))}
              </div>
            )}
            {project.challenges && project.challenges.length > 0 && (
              <p className="case-line" data-reveal>
                <b>Hard parts.</b> {project.challenges.join(', ')}.
              </p>
            )}
          </section>
        )}

        <section id="stack" className="case-block" data-track="STACK">
          <h2 className="case-h" data-reveal>Built with</h2>
          <div className="stack-list">
            {stackRows(project.stack).map(([layer, tools]) => (
              <div key={layer} className="stack-row" data-reveal>
                <b>{layer}</b>
                <div className="chips">
                  {tools.map((tool) => (
                    <span key={tool} className="chip">
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {project.results && project.results.length > 0 && (
          <section id="results" className="case-block" data-track="RESULTS">
            <h2 className="case-h" data-reveal>Results</h2>
            <div className="results" data-reveal="row">
              {project.results.map((result) => (
                <div key={result.label} className="result">
                  <b>{result.value}</b>
                  <span>{result.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="case-next" data-track="NEXT">
          <Link to={`/work/${next.slug}`} className="next" onClick={() => track('PROJECT', 'CLICK', `NEXT:${next.slug}`)}>
            <span className="kicker">Next</span>
            <span className="next-name">{next.name}</span>
            <span className="next-tag">{next.tagline}</span>
            <Icon name="arrow" size={28} className="next-go" />
          </Link>
        </section>
      </div>
    </main>
  );
}
