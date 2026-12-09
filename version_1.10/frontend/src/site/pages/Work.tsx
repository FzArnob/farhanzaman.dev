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

/** media.images entries: a path, or a path with a caption. */
interface Shot {
  src: string;
  caption?: string;
}
function shotsOf(project: Project): Shot[] {
  return (project.media.images ?? []).map((item) => (typeof item === 'string' ? { src: item } : item));
}

/*
 * While screenshots are still to come, the development server marks where
 * they will go; the live site shows nothing until a picture is added.
 */
const MARK_EMPTY_SLOTS = import.meta.env.DEV;

/** A screenshot in the page: click it to open the photo viewer. */
function Figure({ shot, label, onOpen, wide = false }: { shot: Shot; label: string; onOpen: () => void; wide?: boolean }) {
  return (
    <figure className={`sw-figure${wide ? ' is-wide' : ''}`} data-reveal>
      <button type="button" className="sw-shot" onClick={onOpen} aria-label={`Open ${label}`}>
        <img src={shot.src} alt={shot.caption ?? label} loading="lazy" referrerPolicy="no-referrer" />
      </button>
      {shot.caption && <figcaption>{shot.caption}</figcaption>}
    </figure>
  );
}

/** Where a screenshot will go (development server only). */
function EmptySlot({ label, wide = false }: { label: string; wide?: boolean }) {
  if (!MARK_EMPTY_SLOTS) return null;
  return (
    <figure className={`sw-figure sw-slot${wide ? ' is-wide' : ''}`} aria-hidden="true">
      <div className="sw-shot">
        <Icon name="sidebar" size={22} />
        <span>{label}</span>
        <small>Add to media.images</small>
      </div>
    </figure>
  );
}

export function CaseStudyPage() {
  const { slug } = useParams();
  const data = usePortfolio();
  const project = data.projects.find((item) => item.slug === slug);
  if (!project) return <Navigate to="/work" replace />;
  return <ProjectPage key={project.slug} project={project} />;
}

function stackRows(stack: Project['stack']): [string, string[]][] {
  return Array.isArray(stack) ? [['Stack', stack]] : Object.entries(stack);
}

/** What SyncBot offers to answer about one project; nothing is sent until the visitor picks. */
function projectQuestions(project: Project, first: string): string[] {
  const name = project.name;
  return [
    `How does ${name} work under the hood?`,
    `Which technologies does ${name} use, and why?`,
    ...(project.engineering?.length || project.challenges?.length ? [`What was the hardest technical problem in ${name}, and how was it solved?`] : []),
    project.ai ? `How does ${name} use AI?` : `What does ${name} do?`,
    `What was ${first}'s role on ${name}?`,
    ...(project.results?.length ? [`What results did ${name} deliver?`] : []),
  ];
}

/*
 * One piece of software I built: what it is and does, the stack, how it is
 * put together, the hard engineering problems and how I solved them, the
 * features, my part (for team work), the numbers, and the screens. Not a case
 * study: the page is about the software and the engineering in it.
 */
function ProjectPage({ project }: { project: Project }) {
  const data = usePortfolio();
  const root = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState('');
  const [viewing, setViewing] = useState<number | null>(null);
  const pills = useRef<HTMLDivElement>(null);
  const group = data.meta.groups[project.group];

  usePage(root, { title: `${project.name} · ${data.person.display_name}`, page: 'CASE_STUDY', detail: project.slug });
  useProjectScene(root, project.slug);

  const all = ORDER.flatMap((g) => sorted(data, g));
  const next = all[(all.findIndex((item) => item.slug === project.slug) + 1) % all.length];
  const links = Object.entries(project.links).filter(([, url]) => !!url) as [string, string][];
  const linkLabel: Record<string, string> = { live: 'Open it', source: 'Source code', download: 'Download', video: 'Watch' };

  const shots = shotsOf(project);
  const [lead, ...rest] = shots;
  const video = project.media.video ? playable(project.media.video) : null;
  const open = (index: number) => {
    setViewing(index);
    track('PROJECT', 'CLICK', `SHOT:${project.slug}:${index + 1}`);
  };

  const spec: [string, string][] = [
    ['Type', project.kind],
    ['Built', formatPeriod(project.period)],
    ['Status', project.status],
    ['My role', project.role],
  ];
  if (project.client) spec.push(['For', `${project.client.name}${project.client.via ? `, via ${project.client.via}` : ''}`]);
  if (project.team) spec.push(['Team', project.team]);
  if (project.method) spec.push(['Process', project.method]);

  // Problems solved: the full write-ups, or (older entries) just their names.
  const engineering: NonNullable<Project['engineering']> = project.engineering?.length
    ? project.engineering
    : (project.challenges ?? []).map((title) => ({ title, problem: '', fix: '' }));
  const hasArchitecture = !!(project.architecture?.length || project.loop);
  const hasScreens = rest.length > 0 || !!video || MARK_EMPTY_SLOTS;

  // Only the sections this project has, in reading order.
  const sections = [
    ['overview', 'Overview'],
    ['stack', 'Tech stack'],
    hasArchitecture && ['architecture', 'Architecture'],
    engineering.length && ['engineering', 'Engineering'],
    project.features?.length && ['features', 'Features'],
    project.contributions?.length && ['my-part', 'My part'],
    project.results?.length && ['results', 'Results'],
    hasScreens && ['screens', 'Screens'],
  ].filter(Boolean) as [string, string][];
  const number = (id: string) => String(sections.findIndex(([key]) => key === id) + 1).padStart(2, '0');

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

  /* A section heading: its number on the page, and its title. */
  const heading = (id: string, title: string) => (
    <h2 className="sw-h" data-reveal>
      <span className="sw-num">{number(id)}</span>
      {title}
    </h2>
  );

  return (
    <main ref={root} className="page case sw with-aside">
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
          {/* The spec line: what kind of software, when, its state, and my part. */}
          <dl className="sw-spec" data-reveal="stagger">
            {spec.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="case-actions" data-reveal>
            <button type="button" className="btn btn-solid" onClick={() => goTo(sections[1]?.[0] ?? 'overview')}>
              Technical details <Icon name="chevron" size={16} />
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

      <div className="wrap case-flow sw-flow">
        {/* ---------------------------------------------------- overview */}
        <section id="overview" className="sw-block" data-track="OVERVIEW">
          {heading('overview', 'Overview')}
          <p className="sw-lede" data-reveal>
            {project.summary}
          </p>
          {project.story && (
            <dl className="sw-facts" data-reveal="stagger">
              <div>
                <dt>Built for</dt>
                <dd>{project.story.people}</dd>
              </div>
              <div>
                <dt>Why it exists</dt>
                <dd>{project.story.problem}</dd>
              </div>
              <div>
                <dt>Core idea</dt>
                <dd>{project.story.approach}</dd>
              </div>
            </dl>
          )}
          {lead ? (
            <Figure shot={lead} label={`${project.name}, screenshot 1`} onOpen={() => open(0)} wide />
          ) : (
            <EmptySlot label="Main screenshot" wide />
          )}
        </section>

        {/* ------------------------------------------------------- stack */}
        <section id="stack" className="sw-block" data-track="STACK">
          {heading('stack', 'Tech stack')}
          <div className="sw-stack">
            {stackRows(project.stack).map(([layer, tools]) => (
              <div key={layer} className="sw-layer" data-reveal>
                <h3>{layer}</h3>
                <div className="chips">
                  {tools.map((tool) => (
                    <span key={tool} className="chip">
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {project.ai && (
              <div className="sw-layer sw-ai" data-reveal>
                <h3>AI models</h3>
                <div className="chips">
                  {project.ai.models.map((model) => (
                    <span key={model} className="chip">
                      {model}
                    </span>
                  ))}
                </div>
                <p>{project.ai.does}</p>
              </div>
            )}
          </div>
        </section>

        {/* ------------------------------------------------ architecture */}
        {hasArchitecture && (
          <section id="architecture" className="sw-block" data-track="ARCHITECTURE">
            {heading('architecture', 'Architecture')}
            {project.architecture && project.architecture.length > 0 && (
              <ol className="sw-pipeline">
                {project.architecture.map((item) => (
                  <li key={item.part} data-reveal>
                    <b>{item.part}</b>
                    <span>{item.detail}</span>
                  </li>
                ))}
              </ol>
            )}
            {project.loop && (
              <div className="sw-loop" data-reveal>
                <h3>How it checks its own work</h3>
                <div className="loop-row" data-reveal="stagger">
                  {(['plan', 'make', 'look', 'fix'] as const).map((step) => (
                    <div key={step}>
                      <b>{step}</b>
                      <p>{project.loop![step]}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ------------------------------------------------- engineering */}
        {engineering.length > 0 && (
          <section id="engineering" className="sw-block" data-track="ENGINEERING">
            {heading('engineering', 'Engineering challenges')}
            <p className="sw-intro" data-reveal>
              The hard technical problems in building it, and how I solved them.
            </p>
            <div className="sw-problems">
              {engineering.map((item, index) => (
                <article key={item.title} className="sw-problem" data-reveal>
                  <header>
                    <span className="sw-problem-n">{String(index + 1).padStart(2, '0')}</span>
                    <h3>{item.title}</h3>
                  </header>
                  {(item.problem || item.fix) && (
                    <div className="sw-problem-body">
                      {item.problem && (
                        <div className="sw-problem-part">
                          <span className="sw-tag">Problem</span>
                          <p>{item.problem}</p>
                        </div>
                      )}
                      {item.fix && (
                        <div className="sw-problem-part is-fix">
                          <span className="sw-tag">Solution</span>
                          <p>{item.fix}</p>
                        </div>
                      )}
                    </div>
                  )}
                  {item.result && (
                    <p className="sw-outcome">
                      <Icon name="check" size={15} /> {item.result}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* ---------------------------------------------------- features */}
        {project.features && project.features.length > 0 && (
          <section id="features" className="sw-block" data-track="FEATURES">
            {heading('features', 'Features')}
            <ul className="sw-features" data-reveal="stagger">
              {project.features.map((feature) => (
                <li key={feature}>
                  <Icon name="check" size={15} />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ----------------------------------------------------- my part */}
        {project.contributions && project.contributions.length > 0 && (
          <section id="my-part" className="sw-block" data-track="MY_PART">
            {heading('my-part', 'My part')}
            <div className="sw-parts">
              {project.contributions.map((item) => (
                <div key={item.title} className="sw-part" data-reveal>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ----------------------------------------------------- results */}
        {project.results && project.results.length > 0 && (
          <section id="results" className="sw-block" data-track="RESULTS">
            {heading('results', 'Results')}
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

        {/* ----------------------------------------------------- screens */}
        {hasScreens && (
          <section id="screens" className="sw-block" data-track="SCREENS">
            {heading('screens', 'Screens')}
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
            <div className="sw-gallery">
              {rest.map((shot, index) => (
                <Figure key={shot.src} shot={shot} label={`${project.name}, screenshot ${index + 2}`} onOpen={() => open(index + 1)} />
              ))}
              {rest.length === 0 && (
                <>
                  <EmptySlot label="Screenshot" />
                  <EmptySlot label="Screenshot" />
                </>
              )}
            </div>
          </section>
        )}

        {viewing !== null && (
          <PhotoViewer
            photos={shots.map((shot, index) => ({ src: shot.src, title: project.name, caption: shot.caption ?? `screenshot ${index + 1}` }))}
            index={viewing}
            onIndex={setViewing}
            onClose={() => setViewing(null)}
            noReferrer
          />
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
