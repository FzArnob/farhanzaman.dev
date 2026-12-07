import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendDirectMessage } from '../../lib/api';
import { openAgent } from '../agent/store';
import { featured, usePortfolio } from '../data/portfolio';
import { formatPeriod, yearOf } from '../data/types';
import { gsap, reducedMotion, SplitText } from '../motion/motion';
import { stage, useScene } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { useTheme } from '../theme';
import { track } from '../track';
import { BotMark, Icon } from '../ui/Icons';
import { usePage } from '../ui/Layout';

/* --------------------------------------------------------------- poses */

const HERO: Pose = { shape: 'logo', x: 3.05, y: 0.15, scale: 0.8, rotY: -0.3, spin: 0, scrollTurn: 0.9, flow: 'out' };
const THESIS: Pose = { shape: 'chip', x: 2.9, scale: 0.95, rotX: -0.55, rotY: -0.35, spin: 0.08, scrollTurn: 1.2, flow: 'out' };
// Full-width sections get their shape as a faint backdrop, never over the words.
const FOCUS: Pose = { shape: 'network', x: 0, y: 0, scale: 1.25, rotY: -0.4, spin: 0.05, scrollTurn: 0.8, dim: 0.16, flow: 'right' };
const LAYERS: Pose = { shape: 'stack', x: -2.6, scale: 0.82, rotX: 0.45, rotY: 0.6, spin: 0.05, scrollStretch: [0.55, 1.45], flow: 'up', view: [0, 1.2, 0] };
const WORK: Pose = { shape: 'frame', x: 0, y: 0, scale: 1.3, rotY: -0.3, rotX: 0.1, spin: 0, scrollTurn: 0.6, dim: 0.16, flow: 'right' };
const LOOP: Pose = { shape: 'ring', x: 0, scale: 1, spin: 0, flow: 'out' };
const CAREER: Pose = { shape: 'commits', x: 2.9, scale: 0.85, rotY: -0.3, spin: 0, scrollTurn: 0.9, flow: 'down' };
const BEYOND: Pose = { shape: 'gamepad', x: 3, y: 0.9, scale: 0.6, rotX: -0.35, rotY: -0.4, spin: 0, scrollTurn: 0.8, dim: 0.7, flow: 'left' };
const ASK: Pose = { shape: 'chat', x: -2.7, scale: 0.85, rotY: 0.35, spin: 0, scrollTurn: 0.6, flow: 'out' };
const CONTACT: Pose = { shape: 'plane', x: 3, y: 1.2, scale: 0.7, rotY: -0.25, spin: 0, scrollTurn: 0.5, dim: 0.6, flow: 'right' };

/* --------------------------------------------------------------- pieces */

const GLYPHS = '01<>/{}#*+=';

/** Cycles the roles, each one decoding out of noise. */
function Roles({ roles, start }: { roles: string[]; start: boolean }) {
  const [text, setText] = useState(roles[0] ?? '');
  useEffect(() => {
    if (!start || reducedMotion || roles.length < 2) return;
    let index = 0;
    let frame = 0;
    let timer = 0;
    let raf = 0;
    const run = () => {
      const target = roles[index];
      const done = Math.floor(frame / 2);
      setText(target.split('').map((c, i) => (i < done || c === ' ' ? c : GLYPHS[(i * 7 + frame) % GLYPHS.length])).join(''));
      frame += 1;
      if (done < target.length) raf = requestAnimationFrame(run);
      else
        timer = window.setTimeout(() => {
          index = (index + 1) % roles.length;
          frame = 0;
          raf = requestAnimationFrame(run);
        }, 2400);
    };
    timer = window.setTimeout(() => (raf = requestAnimationFrame(run)), 1800);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [start, roles]);
  return (
    <span className="roles" aria-label={roles.join(', ')}>
      <span aria-hidden="true">{text}</span>
    </span>
  );
}

/** Buttons that lean toward the pointer. */
function magnetic(event: MouseEvent<HTMLElement>) {
  if (reducedMotion) return;
  const el = event.currentTarget;
  const box = el.getBoundingClientRect();
  const x = event.clientX - box.left - box.width / 2;
  const y = event.clientY - box.top - box.height / 2;
  el.style.transform = `translate(${x * 0.22}px, ${y * 0.3}px)`;
}
function unmagnet(event: MouseEvent<HTMLElement>) {
  event.currentTarget.style.transform = '';
}

/** Splits the thesis into words, marking the highlighted phrases. */
function ThesisWords({ text, highlights }: { text: string; highlights: string[] }) {
  const parts: { word: string; hl: boolean }[] = [];
  let rest = text;
  while (rest.length) {
    const hit = highlights
      .map((phrase) => ({ phrase, at: rest.indexOf(phrase) }))
      .filter((item) => item.at >= 0)
      .sort((a, b) => a.at - b.at)[0];
    const plain = hit ? rest.slice(0, hit.at) : rest;
    plain.split(/\s+/).filter(Boolean).forEach((word) => parts.push({ word, hl: false }));
    if (!hit) break;
    hit.phrase.split(/\s+/).forEach((word) => parts.push({ word, hl: true }));
    rest = rest.slice(hit.at + hit.phrase.length);
  }
  return (
    <p className="thesis-text" data-scrub>
      {parts.map((part, index) => {
        const next = parts[index + 1]?.word ?? '';
        const gap = next && !/^[,.;:!?)]/.test(next) ? ' ' : '';
        return (
          <span key={index} className={`w${part.hl ? ' hl' : ''}`}>
            {part.word}
            {gap}
          </span>
        );
      })}
    </p>
  );
}

function ContactForm({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const from = String(form.get('email') ?? '').trim();
    const message = String(form.get('message') ?? '').trim();
    if (!name || !/^\S+@\S+\.\S+$/.test(from) || message.length < 5) {
      setState('failed');
      setError('Please add your name, a valid email and a short message.');
      return;
    }
    setState('sending');
    try {
      await sendDirectMessage({ name, email: from, subject: `Portfolio: ${name}`, message });
      setState('sent');
      stage.burst();
      track('CONTACT_FORM', 'SUBMIT', 'SENT');
    } catch (err) {
      setState('failed');
      setError(`It didn't go through${err instanceof Error && err.message ? ` (${err.message})` : ''}. Email me at ${email} instead.`);
      track('CONTACT_FORM', 'SUBMIT', 'FAILED');
    }
  };
  if (state === 'sent') {
    return (
      <div className="form-done" role="status">
        <Icon name="check" size={28} />
        <p>Thanks, it's on its way. I'll reply soon.</p>
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit} noValidate data-reveal="stagger">
      <label>
        <span>Name</span>
        <input name="name" autoComplete="name" required />
      </label>
      <label>
        <span>Email</span>
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="form-wide">
        <span>What do you want to build?</span>
        <textarea name="message" rows={4} required />
      </label>
      <div className="form-foot">
        {state === 'failed' && <p className="form-error">{error}</p>}
        <button type="submit" className="btn btn-solid" disabled={state === 'sending'} onMouseMove={magnetic} onMouseLeave={unmagnet}>
          {state === 'sending' ? 'Sending…' : 'Send it'} <Icon name="arrow" size={16} />
        </button>
      </div>
    </form>
  );
}

/* ----------------------------------------------------------------- page */

export function HomePage() {
  const data = usePortfolio();
  const navigate = useNavigate();
  const root = useRef<HTMLElement>(null);
  const refs = {
    hero: useRef<HTMLElement>(null),
    thesis: useRef<HTMLElement>(null),
    focus: useRef<HTMLElement>(null),
    layers: useRef<HTMLElement>(null),
    work: useRef<HTMLElement>(null),
    loop: useRef<HTMLElement>(null),
    career: useRef<HTMLElement>(null),
    beyond: useRef<HTMLElement>(null),
    ask: useRef<HTMLElement>(null),
    contact: useRef<HTMLElement>(null),
  };
  const [arrived, setArrived] = useState(reducedMotion);
  const theme = useTheme();
  const { positioning: pos, person } = data;

  usePage(root, { title: `${person.display_name} · ${pos.roles.slice(0, 2).join(' & ')}`, page: 'HOME' });
  useScene(refs.hero, HERO, arrived);
  useScene(refs.thesis, THESIS);
  useScene(refs.focus, FOCUS);
  useScene(refs.layers, LAYERS);
  useScene(refs.work, WORK);
  useScene(refs.loop, LOOP);
  useScene(refs.career, CAREER);
  useScene(refs.beyond, BEYOND);
  useScene(refs.ask, ASK);
  useScene(refs.contact, CONTACT);

  // Arrival: the particles gather into the mark, then make room for the words.
  useEffect(() => {
    // Re-mounted mid-page by a theme switch: the sections take it from here.
    if (window.scrollY > 300) {
      setArrived(true);
      return;
    }
    if (reducedMotion) {
      stage.go(HERO, 0);
      return;
    }
    const seen = sessionStorage.getItem('intro.seen');
    const hold = seen ? 900 : 2700;
    stage.go({ ...HERO, x: 0, y: 0.05, scale: seen ? 0.85 : 1.0, rotY: 0 }, seen ? 1500 : 2600);
    const timer = window.setTimeout(() => {
      sessionStorage.setItem('intro.seen', '1');
      stage.go(HERO, 1600);
      setArrived(true);
    }, hold);
    return () => window.clearTimeout(timer);
  }, []);

  // The hero's own entrance, once the mark has moved aside.
  useEffect(() => {
    const hero = refs.hero.current;
    if (!hero || !arrived) return;
    if (reducedMotion) {
      hero.classList.add('is-shown');
      return;
    }
    let split: SplitText | null = null;
    const ctx = gsap.context(() => {
      void document.fonts.ready.then(() => {
        const title = hero.querySelector<HTMLElement>('.hero-title');
        if (!title) return;
        split = SplitText.create(title, { type: 'lines,chars', mask: 'lines', aria: 'auto' });
        const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
        // The from() tweens below hide everything first, so showing the block now cannot flash.
        tl.from(hero.querySelector('.eyebrow'), { autoAlpha: 0, y: 12, duration: 0.8 })
          .from(split.chars, { yPercent: 118, rotate: 7, duration: 1.1, stagger: 0.016 }, '<0.1')
          .from(hero.querySelector('.hero-roles'), { autoAlpha: 0, y: 16, duration: 0.9 }, '-=0.7')
          .from(hero.querySelector('.hero-intro'), { autoAlpha: 0, y: 18, duration: 1 }, '-=0.6')
          .from(hero.querySelectorAll('.hero-actions > *'), { autoAlpha: 0, y: 14, stagger: 0.08, duration: 0.8 }, '-=0.6')
          .from(hero.querySelector('.scroll-cue'), { autoAlpha: 0, duration: 1 }, '-=0.3');
        hero.classList.add('is-shown');
      });
    }, hero);
    return () => {
      ctx.revert();
      (split as SplitText | null)?.revert();
    };
  }, [arrived, refs.hero]);

  const picks = featured(data);
  const living = data.projects.filter((p) => p.group === 'living-tools');
  const careerRoles = data.career.filter((role) => role.type !== 'Own work').concat(data.career.filter((role) => role.type === 'Own work'));

  return (
    <main ref={root} className="home">
      {/* ------------------------------------------------------------- arrival */}
      <section ref={refs.hero} className={`hero${arrived ? ' is-arrived' : ''}`} data-track="HERO">
        <div className="wrap hero-inner">
          <p className="eyebrow">
            {theme === 'classic' ? (
              <>
                <span className="eyebrow-issue">No. 1.10</span> The work of {person.display_name} · {person.location} ·{' '}
                {new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
              </>
            ) : theme === 'retro' ? (
              <>
                <span className="eyebrow-p1">PLAYER 1</span> {person.display_name.toUpperCase()} · {person.location.split(',')[0].toUpperCase()}
              </>
            ) : (
              <>
                <span className="dot" /> {person.display_name} · {person.location}
              </>
            )}
          </p>
          <h1 className="hero-title">{pos.headline}</h1>
          <p className="hero-roles">
            <Roles roles={pos.roles} start={arrived} />
          </p>
          <p className="hero-intro">{pos.short_intro ?? pos.intro}</p>
          <div className="hero-actions">
            <Link to="/work" className="btn btn-solid" onMouseMove={magnetic} onMouseLeave={unmagnet} onClick={() => track('CTA', 'CLICK', 'HERO_WORK')}>
              {theme === 'retro' ? '▶ PRESS START' : theme === 'classic' ? 'Read the work' : 'See the work'} <Icon name="arrow" size={16} />
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onMouseMove={magnetic}
              onMouseLeave={unmagnet}
              onClick={() => {
                track('CTA', 'CLICK', 'HERO_ASK');
                openAgent('panel');
              }}
            >
              <BotMark size={18} /> {theme === 'retro' ? 'ASK THE AI' : 'Ask my AI'}
            </button>
          </div>
        </div>
        <div className="scroll-cue" aria-hidden="true">
          <span />
          {theme === 'retro' ? '▼ PRESS DOWN' : theme === 'classic' ? 'Continue reading' : 'Scroll'}
        </div>
      </section>

      {/* -------------------------------------------------------------- thesis */}
      <section ref={refs.thesis} className="scene thesis" data-track="THESIS">
        <div className="thesis-pin" data-scrub-zone>
          <div className="wrap">
            <p className="kicker" data-reveal>What I believe</p>
            <ThesisWords text={pos.thesis} highlights={pos.thesis_highlights} />
          </div>
        </div>
        <div className="wrap numbers" data-reveal="stagger">
          {data.numbers.map((item) => (
            <div key={item.label} className="number">
              <b>
                <span data-count={item.value}>{item.value}</span>
                <em>{item.suffix}</em>
              </b>
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ----------------------------------------------- what I do, and how */}
      <section ref={refs.focus} id="approach" className="scene focus" data-track="FOCUS">
        <div className="wrap">
          <p className="kicker" data-reveal>What I do</p>
          <div className="focus-list">
            {data.focus.map((item, index) => (
              <article key={item.id} className="focus-item" data-reveal data-delay={index * 0.08}>
                <span className="focus-n">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.line}</p>
                <p className="focus-points">{item.points.join(' · ')}</p>
              </article>
            ))}
          </div>
          <p className="kicker steps-kicker" data-reveal>{data.approach.title}</p>
          <ol className="steps" data-reveal="stagger">
            {data.approach.steps.map((step, index) => (
              <li key={step.id}>
                <span className="steps-n">0{index + 1}</span>
                <b>{step.title}</b>
                <span className="steps-text">{step.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* -------------------------------------------------------------- layers */}
      <section ref={refs.layers} className="scene layers side-right" data-track="LAYERS">
        <div className="wrap split">
          <div className="split-text">
            <p className="kicker" data-reveal>How I build</p>
            <h2 data-split="words">Every system, layer by layer, from the data up.</h2>
            <div className="layer-list">
              {[...data.build_layers].reverse().map((layer, index, all) => (
                <div key={layer.id} className="layer-row" data-reveal>
                  <span className="layer-n">L{all.length - index}</span>
                  <b>{layer.title}</b>
                  <span className="layer-tools">{layer.tools.join(' · ')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- work */}
      <section ref={refs.work} id="work" className="scene work" data-track="WORK">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker" data-reveal>Selected work</p>
            <h2 data-split="words">Things I designed end to end, and shipped.</h2>
          </div>
          <ul className="rows">
            {picks.map((project, index) => (
              <li key={project.slug} data-reveal>
                <Link
                  to={`/work/${project.slug}`}
                  className="row"
                  onClick={() => track('PROJECT', 'CLICK', `HOME:${project.slug}`)}
                >
                  <span className="row-n">{String(index + 1).padStart(2, '0')}</span>
                  <span className="row-main">
                    <span className="row-name">{project.name}</span>
                    <span className="row-tag">{project.tagline}</span>
                  </span>
                  <span className="row-meta">
                    <span>{data.meta.groups[project.group].title}</span>
                    <span>{yearOf(project)}</span>
                  </span>
                  <Icon name="arrow-up-right" size={22} className="row-go" />
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/work" className="btn btn-ghost more" onClick={() => track('CTA', 'CLICK', 'ALL_WORK')}>
            All {data.projects.length} projects <Icon name="arrow" size={16} />
          </Link>
        </div>
      </section>

      {/* ---------------------------------------------------------------- loop */}
      <section ref={refs.loop} className="scene loop" data-track="LOOP">
        <div className="loop-stage">
          {data.loop.steps.map((step, index) => (
            <div key={step.id} className={`loop-knot k${index}`} data-reveal data-delay={index * 0.12}>
              <b>{step.title}</b>
              <span>{step.text}</span>
            </div>
          ))}
          <div className="loop-core">
            <p className="kicker" data-reveal>Living tools</p>
            <h2 data-split="words">{data.loop.line}</h2>
            <div className="loop-tools" data-reveal="stagger">
              {living.map((project) => (
                <Link key={project.slug} to={`/work/${project.slug}`} onClick={() => track('PROJECT', 'CLICK', `LOOP:${project.slug}`)}>
                  {project.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- career */}
      <section ref={refs.career} className="scene career" data-track="CAREER">
        <div className="wrap">
          <p className="kicker" data-reveal>Where I've worked</p>
          <h2 data-split="words">Five years of shipping, for others and for myself.</h2>
          <ol className="timeline">
            {careerRoles.map((role) => (
              <li key={role.org} data-reveal>
                <span className="timeline-when">{formatPeriod(role.period)}</span>
                <div>
                  <h3>
                    {role.title} <span>· {role.org}</span>
                  </h3>
                  {role.line && <p>{role.line}</p>}
                </div>
              </li>
            ))}
          </ol>
          <Link to="/about" className="btn btn-ghost more" onClick={() => track('CTA', 'CLICK', 'ABOUT')}>
            More about me <Icon name="arrow" size={16} />
          </Link>
        </div>
      </section>

      {/* -------------------------------------------------------------- beyond */}
      <section ref={refs.beyond} className="scene beyond" data-track="BEYOND">
        <div className="wrap">
          <p className="kicker" data-reveal>Beyond code</p>
          <h2 data-split="words">I draw, paint, take photos and play.</h2>
        </div>
        <div className="strip" data-reveal>
          {data.art.items.slice(0, 8).map((item) => (
            <button
              key={item.title}
              type="button"
              className="strip-item"
              onClick={() => {
                track('ART_ITEM', 'CLICK', `HOME:${item.title}`);
                navigate('/hobbies#art');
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
        <div className="wrap beyond-links" data-reveal>
          <Link to="/hobbies#art" className="btn btn-ghost">
            The gallery <Icon name="arrow" size={16} />
          </Link>
          <Link to="/hobbies#gaming" className="btn btn-ghost">
            {data.gaming.channel}: {Math.round(data.gaming.stats.views / 1000)}K views <Icon name="arrow" size={16} />
          </Link>
        </div>
      </section>

      {/* ----------------------------------------------------------------- ask */}
      <section ref={refs.ask} className="scene ask side-right" data-track="ASK">
        <div className="wrap split">
          <div className="split-text">
            <p className="kicker" data-reveal>Ask my AI</p>
            <h2 data-split="words">Questions at 3am? SyncBot knows my work end to end.</h2>
            <p className="lede" data-reveal>
              It answers about my projects and how I build, and helps with anything else: code, maths, writing, a live web search.
              Pick the model you like; the conversation follows you.
            </p>
            <div className="ask-chips" data-reveal="stagger">
              {data.syncbot.suggestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => {
                    track('CTA', 'CLICK', `ASK_SUGGESTION:${question}`);
                    openAgent('panel', question);
                  }}
                >
                  {question} <Icon name="arrow-up-right" size={14} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- contact */}
      <section ref={refs.contact} id="contact" className="scene contact" data-track="CONTACT">
        <div className="wrap contact-inner">
          <p className="kicker" data-reveal>{pos.availability.open ? 'Open to new work' : 'Say hello'}</p>
          <h2 className="contact-title" data-split="chars">
            {data.contact.headline}
          </h2>
          <p className="lede" data-reveal>
            {data.contact.line} {pos.availability.line}
          </p>
          <a className="contact-mail" href={`mailto:${data.contact.email}`} data-reveal onClick={() => track('SOCIAL', 'CLICK', 'EMAIL_BIG')}>
            {data.contact.email}
          </a>
          <ContactForm email={data.contact.email} />
        </div>
      </section>
    </main>
  );
}
