import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { sendDirectMessage } from '../../lib/api';
import { openAgent } from '../agent/store';
import { featured, loadGamingVideos, usePortfolio } from '../data/portfolio';
import { formatPeriod, grownTotal, isCurrent, newestFirst, numberShown, yearOf, type Growth, type Portfolio } from '../data/types';
import { gsap, reducedMotion, scrollToElement, SplitText } from '../motion/motion';
import { stage, useScene } from '../stage/director';
import type { Pose } from '../stage/Stage';
import { useTheme } from '../theme';
import { track } from '../track';
import { Icon } from '../ui/Icons';
import { usePage } from '../ui/Layout';
import { PhotoViewer } from '../ui/PhotoViewer';
import type { GamingVideo } from '../../types/gaming';
import { useResumeDownload } from '../resume/useResume';

/* --------------------------------------------------------------- poses */

const HERO: Pose = { shape: 'logo', x: 3.05, y: 0.15, scale: 0.8, rotY: -0.3, spin: 0, scrollTurn: 0.9, flow: 'out' };
const THESIS: Pose = { shape: 'chip', x: 2.9, scale: 0.95, rotX: -0.55, rotY: -0.35, spin: 0.08, scrollTurn: 1.2, flow: 'out' };
// Full-width sections get their shape as a faint backdrop, never over the words.
/*
 * One climb, from the numbers to the end of the career: someone walking up a
 * staircase that keeps coming. It moves only with the scroll (three steps a
 * screen, counted from the top of the page), so the walk carries on unbroken
 * from section to section; each section only places it and sets how far the
 * climber has evolved (they brighten as the story goes on).
 */
const CLIMB = { shape: 'ascent', rotY: -0.08, spin: 0, flow: 'up' } as const;
const STEPS_PER_SCREEN = 3;
// The numbers: the climb begins, faint behind the counts.
const NUMBERS: Pose = { ...CLIMB, x: 0.9, y: -0.2, scale: 0.85, dim: 0.2, animate: { perScreen: STEPS_PER_SCREEN, evolve: 0.15 } };
// What I do: still behind the text, a little brighter.
const FOCUS: Pose = { ...CLIMB, x: 0.9, y: -0.2, scale: 0.85, dim: 0.34, animate: { perScreen: STEPS_PER_SCREEN, evolve: 0.5 } };
// Where I've worked: it moves right, beside the timeline, and comes up to full brightness.
const CAREER: Pose = { ...CLIMB, x: 2.75, y: -0.05, scale: 0.92, dim: 0.75, animate: { perScreen: STEPS_PER_SCREEN, evolve: 1 } };
// Selected work: agents at work. Each hangs on a long thin thread and, as you
// scroll through the list, falls and spirals round the axis, paying out thread
// behind it (what's drawn above stays put). The page labels the heads (WorkAgents).
const WORK: Pose = {
  shape: 'agents',
  x: 2.45,
  y: 0.15,
  scale: 0.95,
  spin: 0,
  dim: 0.7,
  flow: 'down',
  animate: { perSection: 1, evolve: 1 },
};
// The loop holds the screen for two screens of scroll. First a line says what's coming,
// word by word (LoopRing), while the ring starts gathering behind it; the line leaves, the ring
// closes from Plan round to Fix, then rolls a three-quarter turn so each step takes the top in
// order, and holds on Fix.
// Ranges are fractions of the section's scroll (its sticky stretch is ~0.2-0.8).
const LOOP: Pose = {
  shape: 'ring',
  x: 0,
  scale: 1,
  spin: 0,
  flow: 'sweep',
  assemble: [0.2, 0.47],
  scrollSpin: { turn: -Math.PI * 1.5, range: [0.52, 0.78] },
  // On a phone, set by loopPose from the screen's width.
  narrowScale: 0.52,
};
/**
 * The ring on a phone: its diameter about 64% of the screen's width, so it
 * fills the screen and Make and Fix still fit beside it. The stage sizes
 * shapes by the screen's height (a 35° view from 12.5 units on a tall
 * screen), so the scale is worked out from the width over the height.
 */
function loopPose(): Pose {
  const w = window.innerWidth;
  const h = document.querySelector<HTMLElement>('.stage')?.clientHeight || window.innerHeight;
  if (w >= 900 || w / h >= 1) return LOOP;
  const unitsPerPx = (2 * 12.5 * Math.tan((35 / 2) * (Math.PI / 180))) / h;
  const fit = (0.32 * w * unitsPerPx) / RING_R;
  return { ...LOOP, narrowScale: Math.min(1, Math.max(0.45, fit)) };
}
const BEYOND: Pose = { shape: 'gamepad', x: 3, y: 0.9, scale: 0.6, rotX: -0.35, rotY: -0.4, spin: 0, scrollTurn: 0.8, dim: 0.7, flow: 'left' };
const BEYOND_HALO: Pose = { shape: 'halo', x: 0, scale: 1, spin: 0, dim: 0.45, flow: 'out' };
const ASK: Pose = { shape: 'chat', x: -2.7, scale: 0.85, rotY: 0.35, spin: 0, scrollTurn: 0.6, flow: 'out' };
const CONTACT: Pose = { shape: 'plane', x: 3, y: 1.2, scale: 0.7, rotY: -0.25, spin: 0, scrollTurn: 0.5, dim: 0.6, flow: 'right' };

/* --------------------------------------------------------------- pieces */

const GLYPHS = '01<>/{}#*+=';

const decoding = new WeakMap<HTMLElement, number>();
/**
 * Writes `text` into `el` by decoding it out of glyph noise, left to right: the
 * hero roles' effect, quicker, for longer lines. A new call cancels one already
 * running in the same element, so fast scrolling never garbles it.
 */
function decodeInto(el: HTMLElement, text: string, charsPerFrame = 1.6) {
  cancelAnimationFrame(decoding.get(el) ?? 0);
  if (reducedMotion) {
    el.textContent = text;
    return;
  }
  let frame = 0;
  const run = () => {
    const done = Math.floor(frame * charsPerFrame);
    el.textContent = text
      .split('')
      .map((c, i) => (i < done || c === ' ' ? c : GLYPHS[(i * 7 + frame) % GLYPHS.length]))
      .join('');
    frame += 1;
    if (done < text.length) decoding.set(el, requestAnimationFrame(run));
  };
  decoding.set(el, requestAnimationFrame(run));
}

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

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** The ring's radius in shapes.ts, and how far outside it the words sit. */
const RING_R = 2.0;
const WORD_OUT = 1.3;
/** The line before the ring, unless the data has its own. */
const LOOP_INTRO = 'Let me show you how Living Software works...';
/** Parts of the section's scroll (0..1, as the stage measures it) where the line comes in, word by word, and goes. */
const INTRO_IN: [number, number] = [0.06, 0.24];
const INTRO_OUT: [number, number] = [0.33, 0.39];
/** The section's scroll as the stage measures it: from its top at 62% of the screen to its bottom at 38%. */
const sectionProgress = (rect: DOMRect, vh: number) => (vh * 0.62 - rect.top) / (rect.height + vh * 0.24);
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Splits words (their widths) into the fewest lines, two at least, that fit
 * `room`, choosing the breaks that keep the longest line shortest.
 */
function balanceLines(widths: number[], gap: number, room: number): number[][] {
  const n = widths.length;
  const span = (a: number, b: number) => widths.slice(a, b).reduce((sum, w) => sum + w, 0) + gap * (b - a - 1);
  for (let count = Math.min(2, n); count <= n; count += 1) {
    let best: number[][] | null = null;
    let bestWidth = Infinity;
    const walk = (from: number, left: number, acc: number[][], widest: number) => {
      if (left === 1) {
        const w = span(from, n);
        if (w > room) return;
        const top = Math.max(widest, w);
        if (top < bestWidth) {
          bestWidth = top;
          best = [...acc, Array.from({ length: n - from }, (_, k) => from + k)];
        }
        return;
      }
      for (let to = from + 1; to <= n - left + 1; to += 1) {
        const w = span(from, to);
        if (w > room) break;
        walk(to, left - 1, [...acc, Array.from({ length: to - from }, (_, k) => from + k)], Math.max(widest, w));
      }
    };
    walk(0, count, [], 0);
    if (best) return best;
  }
  return widths.map((_, i) => [i]);
}

/**
 * Plan, Make, Look, Fix on the particle ring. The words aren't laid out by CSS
 * once the stage is running: every frame the stage says where the ring's four
 * knots are on screen, and each word rides on its knot. So they fly in from
 * around the screen as the ring gathers, roll with it as it turns, and leave
 * with it. Without WebGL, or with reduced motion, they sit in a plain cross.
 */
function LoopRing({ loop, sectionRef }: { loop: Portfolio['loop']; sectionRef: RefObject<HTMLElement | null> }) {
  const view = useRef<HTMLDivElement>(null);
  const core = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const words = useRef<(HTMLSpanElement | null)[]>([]);
  const steps = useRef<(HTMLSpanElement | null)[]>([]);
  const intro = useRef<HTMLParagraphElement>(null);
  const introWords = useRef<(HTMLSpanElement | null)[]>([]);
  const sentence = (loop.intro || LOOP_INTRO).split(/\s+/).filter(Boolean);

  useEffect(() => {
    const section = sectionRef.current;
    if (reducedMotion || !section) return;
    const points: [number, number, number][] = [[0, 0, 0]];
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + Math.PI / 2; // as the knots in shapes.ts: top, left, bottom, right
      points.push([Math.cos(a) * RING_R * WORD_OUT, Math.sin(a) * RING_R * WORD_OUT, 0]);
    }

    let stop: (() => void) | null = null;
    let shown = 0;
    // The step whose words are in the centre: whichever node is at the top.
    let active = -1;
    const mark = (index: number) => steps.current.forEach((el, i) => el?.classList.toggle('is-on', i === index));

    // The intro's word widths and its lines, worked out once per screen width.
    let measuredAt = -1;
    let widths: number[] = [];
    let gap = 0;
    let lineHeight = 0;
    let lines: number[][] = [];
    const measure = (vw: number) => {
      if (measuredAt === vw) return;
      measuredAt = vw;
      widths = introWords.current.map((el) => el?.offsetWidth ?? 0);
      const size = parseFloat(getComputedStyle(intro.current ?? document.body).fontSize);
      gap = size * 0.28;
      lineHeight = size * 1.22;
      // At least two lines, as even as the words allow, none wider than the screen.
      const room = vw * 0.88;
      lines = balanceLines(widths, gap, room);
    };

    /**
     * The line before the ring. Each word comes in at the right end of its line
     * as you scroll, and the line stays centred, so the words already there
     * slide left to make room. Then they leave, first word first, drifting left.
     */
    const drawIntro = (p: number, vw: number) => {
      if (!intro.current) return;
      measure(vw);
      const n = widths.length;
      const told = clamp01((p - INTRO_IN[0]) / (INTRO_IN[1] - INTRO_IN[0])) * n;
      const gone = clamp01((p - INTRO_OUT[0]) / (INTRO_OUT[1] - INTRO_OUT[0]));
      const ks = widths.map((_, i) => smooth(clamp01(told - i)));
      lines.forEach((line, row) => {
        const y = (row - (lines.length - 1) / 2) * lineHeight;
        const total = line.reduce((sum, i, j) => sum + (widths[i] + (j < line.length - 1 ? gap : 0)) * ks[i], 0);
        let x = -total / 2;
        line.forEach((i) => {
          const el = introWords.current[i];
          if (!el) return;
          const k = ks[i];
          const out = smooth(clamp01(gone * 1.7 - (i / Math.max(1, n - 1)) * 0.7));
          const shift = (1 - k) * 28 - out * 70;
          el.style.transform = `translate(${x + shift}px, calc(-50% + ${y.toFixed(1)}px)) translateY(${((1 - k) * 0.35).toFixed(3)}em)`;
          el.style.opacity = String(k * (1 - out));
          const blur = (1 - k) * 8 + out * 8;
          el.style.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : '';
          x += (widths[i] + gap) * k;
        });
      });
    };

    const start = () => {
      if (stop) return;
      stop = stage.watch(points, (frame) => {
        const box = view.current;
        if (!box) return;
        if (!box.classList.contains('is-live')) {
          box.classList.add('is-live');
          // Live, the centre speaks for the step at the top: Plan, until the ring turns.
          if (line.current) line.current.textContent = loop.steps[0]?.text ?? loop.line;
          active = 0;
          mark(0);
        }
        const rect = box.getBoundingClientRect();
        const vh = window.innerHeight;
        const vw = window.innerWidth;
        drawIntro(sectionProgress(section.getBoundingClientRect(), vh), vw);
        // Gathered as far as the particles are; fades as the section lets go of the screen.
        const target = frame.shape === 'ring' ? frame.form : 0;
        shown += (target - shown) * 0.18;
        const hold = clamp01((rect.bottom - vh * 0.45) / (vh * 0.55));

        const [centre, ...knots] = frame.points;
        let top = 0;
        knots.forEach((p, i) => {
          if (p.y < knots[top].y) top = i;
        });
        knots.forEach((p, i) => {
          const el = words.current[i];
          if (!el) return;
          // Each word lands as the stroke reaches its knot (Plan first, Fix last),
          // flying in from far out and swinging round as it comes. They wait
          // for the intro line to leave the middle first.
          const e = easeOut(clamp01((shown - 0.66 - i * 0.06) / 0.16));
          const swing = (1 - e) * 1.5;
          const reach = 1 + (1 - e) * 1.9;
          const dx = p.x - centre.x;
          const dy = p.y - centre.y;
          let x = centre.x + (dx * Math.cos(swing) - dy * Math.sin(swing)) * reach;
          const y = centre.y + (dx * Math.sin(swing) + dy * Math.cos(swing)) * reach;
          // On a narrow screen a landed word is kept inside the edges.
          const half = el.offsetWidth / 2 + 10;
          x += (Math.min(vw - half, Math.max(half, x)) - x) * e;
          el.style.transform = `translate(${x - rect.left}px, ${y - rect.top}px) translate(-50%, -50%) scale(${0.7 + 0.3 * e})`;
          el.style.opacity = String(e * hold);
          el.style.filter = e < 0.98 ? `blur(${((1 - e) * 6).toFixed(1)}px)` : '';
          el.classList.toggle('is-on', shown > 0.97 && i === top);
        });

        // As the ring turns, the centre decodes into the step that has reached the top.
        if (shown > 0.97 && top !== active && line.current && loop.steps[top]) {
          active = top;
          mark(top);
          decodeInto(line.current, loop.steps[top].text);
        }

        const c = core.current;
        if (c) {
          const ce = clamp01((shown - 0.72) / 0.28);
          c.style.transform = `translate(${centre.x - rect.left}px, ${centre.y - rect.top}px) translate(-50%, -50%) scale(${0.94 + 0.06 * ce})`;
          c.style.opacity = String(ce * hold);
        }
      });
    };
    const halt = () => {
      stop?.();
      stop = null;
      shown = 0;
    };

    // Only while the section is near the screen: no work per frame anywhere else.
    const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : halt()), { rootMargin: '25% 0px' });
    seen.observe(section);
    return () => {
      seen.disconnect();
      halt();
      view.current?.classList.remove('is-live');
      mark(-1);
    };
  }, [loop, sectionRef]);

  return (
    <div className="loop-pin">
      <div ref={view} className="loop-view">
        <p ref={intro} className="loop-intro" aria-label={sentence.join(' ')}>
          {sentence.map((word, index) => (
            <span
              key={index}
              ref={(el) => void (introWords.current[index] = el)}
              className={`loop-intro-w${/living/i.test(word) ? ' hl' : index < 2 ? ' lead' : ''}`}
              aria-hidden="true"
            >
              {word}{' '}
            </span>
          ))}
        </p>
        {loop.steps.map((step, index) => (
          <span key={step.id} ref={(el) => void (words.current[index] = el)} className={`loop-word k${index}`}>
            {step.title}
          </span>
        ))}
        <div ref={core} className="loop-core">
          <p className="kicker loop-steps">
            {loop.steps.map((step, index) => (
              <span key={step.id} ref={(el) => void (steps.current[index] = el)}>
                {step.title}
              </span>
            ))}
          </p>
          {/* Without the stage, the loop's own line; live, the step at the top of the ring. */}
          <p ref={line} className="loop-line">
            {loop.line}
          </p>
        </div>
      </div>
    </div>
  );
}

/** The exact running total under a growing number, ticking up as the day goes on. */
function LiveTotal({ growth }: { growth: Growth }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 3000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <small className="number-live">
      <i aria-hidden="true" />
      {grownTotal(growth, now).toLocaleString('en')} and counting
    </small>
  );
}

/**
 * Names on the agents falling and spiralling behind Selected work. Each label
 * rides on its agent's glowing head: the moving shape reports every frame where
 * the heads are and how near the viewer each one is. Labels at the back fade,
 * so the depth reads and the rows underneath stay clear. Wide screens only: on
 * a phone the shape sits behind the text, and labels would crowd it.
 */
function WorkAgents({ agents, sectionRef }: { agents: string[]; sectionRef: RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || !agents.length) return;
    let stop: (() => void) | null = null;
    let shown = 0;
    const start = () => {
      if (stop) return;
      stop = stage.watch([], (frame) => {
        const el = box.current;
        if (!el) return;
        const on = frame.shape === 'agents' && frame.markers.length > 0 && window.innerWidth >= 900;
        shown += ((on ? 1 : 0) - shown) * 0.08;
        el.style.opacity = shown.toFixed(3);
        frame.markers.forEach((p, i) => {
          const tag = tags.current[i];
          if (!tag) return;
          const front = clamp01((p.z + 0.58) / 1.16); // 0 at the back, 1 at the front
          // Whole pixels and no scaling, so the text stays sharp; clear of the glow.
          tag.style.transform = `translate3d(${Math.round(p.x + 24)}px, ${Math.round(p.y - 9)}px, 0)`;
          // At the back a name dims a little, never so far it can't be read.
          tag.style.opacity = (0.68 + 0.32 * front).toFixed(2);
          tag.style.zIndex = front > 0.5 ? '2' : '1';
        });
      });
    };
    const halt = () => {
      stop?.();
      stop = null;
      shown = 0;
      if (box.current) box.current.style.opacity = '0';
    };
    const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : halt()), { rootMargin: '20% 0px' });
    seen.observe(section);
    return () => {
      seen.disconnect();
      halt();
    };
  }, [agents.length, sectionRef]);

  return createPortal(
    <div ref={box} className="agent-tags" aria-hidden="true">
      {agents.map((name, index) => (
        <span key={name} ref={(el) => void (tags.current[index] = el)} className={`agent-tag a${index}`}>
          {name}
        </span>
      ))}
    </div>,
    document.body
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
        {/* No browser writing suggestions here either (see the chat box). */}
        <textarea name="message" rows={4} required {...({ writingsuggestions: 'false' } as Record<string, string>)} />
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



/** 605259 → "605K", 1250000 → "1.3M". */
function shortCount(value: number): string {
  if (value >= 1e6) return `${(value / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1e3) return `${Math.round(value / 1e3)}K`;
  return String(value);
}

/**
 * The channel's three most watched videos and its totals, for the gaming card.
 * Fetched only when the section is near, so the first screen doesn't pay for it.
 */
function useGamingClips(section: RefObject<HTMLElement | null>) {
  const [clips, setClips] = useState<{ top: GamingVideo[]; count: number; views: number }>({ top: [], count: 0, views: 0 });
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        loadGamingVideos()
          .then((data) => {
            const videos = data.pages.flatMap((page) => page.videos);
            setClips({
              top: [...videos].sort((a, b) => b.video_view_count - a.video_view_count).slice(0, 3),
              count: videos.length,
              views: videos.reduce((sum, video) => sum + video.video_view_count, 0),
            });
          })
          .catch(() => undefined);
      },
      { rootMargin: '900px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [section]);
  return clips;
}
export function HomePage() {
  const data = usePortfolio();
  const onResume = useResumeDownload('HERO');
  const root = useRef<HTMLElement>(null);
  const refs = {
    hero: useRef<HTMLElement>(null),
    thesis: useRef<HTMLElement>(null),
    numbers: useRef<HTMLDivElement>(null),
    focus: useRef<HTMLElement>(null),
    work: useRef<HTMLElement>(null),
    loop: useRef<HTMLElement>(null),
    career: useRef<HTMLElement>(null),
    beyond: useRef<HTMLElement>(null),
    beyondBody: useRef<HTMLDivElement>(null),
    ask: useRef<HTMLElement>(null),
    contact: useRef<HTMLElement>(null),
  };
  const [arrived, setArrived] = useState(reducedMotion);
  const theme = useTheme();
  const { positioning: pos, person } = data;

  usePage(root, { title: `${person.display_name} · ${pos.roles.slice(0, 2).join(' & ')}`, page: 'HOME' });
  useScene(refs.hero, HERO, arrived);
  useScene(refs.thesis, THESIS);
  useScene(refs.numbers, NUMBERS);
  useScene(refs.focus, FOCUS);
  useScene(refs.career, CAREER);
  useScene(refs.work, WORK);
  useScene(refs.loop, loopPose);
  useScene(refs.beyond, BEYOND);
  // Once the pictures come up the gamepad breaks into a loose halo round the
  // edges, so it never sits over the art or the gaming card.
  useScene(refs.beyondBody, BEYOND_HALO, true, 'top 70%');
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
    let alive = true;
    /*
     * The timeline is built once the fonts are in, so it is added to the
     * context then (ctx.add): built inside a promise, it would escape the
     * context, survive the clean-up, and a second run (React runs effects
     * twice in development) would take its half-played offsets as home,
     * leaving the buttons and lines stuck a few pixels low.
     */
    const ctx = gsap.context(() => undefined, hero);
    void document.fonts.ready.then(() => {
      if (!alive) return;
      ctx.add(() => {
        const title = hero.querySelector<HTMLElement>('.hero-title');
        if (!title) return;
        // split-line gives each masked line room below for descenders (g, y), per look (base.css, skins.css).
        split = SplitText.create(title, { type: 'lines,chars', mask: 'lines', linesClass: 'split-line', aria: 'auto' });
        const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
        // The tweens below hide everything first, so showing the block now cannot flash.
        // Both ends are given (fromTo), and the movement is cleared at the end: a
        // from() takes "where it is now" as home, and GSAP remembers an earlier
        // run's offset, which left the buttons stuck 14px low.
        const rise = (y: number) => [
          { autoAlpha: 0, y },
          { autoAlpha: 1, y: 0, clearProps: 'transform' },
        ] as const;
        const [rolesFrom, rolesTo] = rise(16);
        const [introFrom, introTo] = rise(18);
        const [actionsFrom, actionsTo] = rise(14);
        tl.from(split.chars, { yPercent: 118, rotate: 7, duration: 1.1, stagger: 0.016 })
          .fromTo(hero.querySelector('.hero-roles'), rolesFrom, { ...rolesTo, duration: 0.9 }, '-=0.7')
          .fromTo(hero.querySelector('.hero-intro'), introFrom, { ...introTo, duration: 1 }, '-=0.6')
          .fromTo(hero.querySelectorAll('.hero-actions > *'), actionsFrom, { ...actionsTo, stagger: 0.08, duration: 0.8 }, '-=0.6')
          .from(hero.querySelector('.scroll-cue'), { autoAlpha: 0, duration: 1 }, '-=0.3');
        hero.classList.add('is-shown');
      });
    });
    return () => {
      alive = false;
      ctx.revert();
      (split as SplitText | null)?.revert();
    };
  }, [arrived, refs.hero]);

  /*
   * The scroll cue shows only at the top of the page. Where the first screen
   * is too short to hold it (a phone with a tall hero) it waits until it has
   * scrolled into view, so it is always seen once before it goes.
   */
  const cue = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const rect = cue.current?.getBoundingClientRect();
      const below = rect ? rect.bottom + window.scrollY - window.innerHeight + 24 : 0;
      setScrolled(window.scrollY > Math.max(8, below));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const [viewing, setViewing] = useState<number | null>(null);
  const clips = useGamingClips(refs.beyond);
  const picks = featured(data);
  const workAgents = data.work_agents ?? [];
  const art = data.art.items;
  const careerRoles = newestFirst(data.career);

  return (
    <main ref={root} className="home">
      {/* ------------------------------------------------------------- arrival */}
      <section ref={refs.hero} className={`hero${arrived ? ' is-arrived' : ''}`} data-track="HERO">
        <div className="wrap hero-inner">
          {/* On phones these sit on a pane of glass over the particles (mobile.css). */}
          <div className="hero-copy">
            <h1 className="hero-title">{pos.headline}</h1>
            <p className="hero-roles">
              <Roles roles={pos.roles} start={arrived} />
            </p>
            <p className="hero-intro">{pos.short_intro ?? pos.intro}</p>
          </div>
          <div className="hero-actions">
            {/* These two stay put: no pointer drift, so they always sit level. */}
            <Link to="/work" className="btn btn-solid" onClick={() => track('CTA', 'CLICK', 'HERO_WORK')}>
              {theme === 'classic' ? 'Read the work' : 'See the work'} <Icon name="arrow" size={16} />
            </Link>
            <a className="btn btn-ghost btn-download" href={`/${person.resume}`} download onClick={onResume}>
              Resume
              {/* Drawn in two parts so the arrow can drop into the tray on hover. */}
              <svg className="dl" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path className="dl-arrow" d="M12 4v11M7 10l5 5 5-5" />
                <path className="dl-tray" d="M5 20h14" />
              </svg>
            </a>
          </div>
        </div>
        {/*
          * The way down: three chevrons, widest on top, that breathe downward
          * in a moving gradient. It fades out once the page scrolls and comes back at the
          * top. A click takes you to the next part.
          */}
        <button
          ref={cue}
          type="button"
          className={`scroll-cue${scrolled ? ' is-gone' : ''}`}
          aria-label="Scroll down"
          tabIndex={scrolled ? -1 : 0}
          onClick={() => {
            track('CTA', 'CLICK', 'SCROLL_CUE');
            if (refs.thesis.current) scrollToElement(refs.thesis.current);
          }}
        >
          <span className="chevron" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
      </section>

      {/* -------------------------------------------------------------- thesis */}
      <section ref={refs.thesis} className="scene thesis" data-track="THESIS">
        <div className="thesis-pin" data-scrub-zone>
          <div className="wrap">
            <p className="kicker" data-reveal>What I believe</p>
            <ThesisWords text={pos.thesis} highlights={pos.thesis_highlights} />
          </div>
        </div>
        <div ref={refs.numbers} className="wrap numbers" data-reveal="row">
          {data.numbers.map((item) => {
            const shown = numberShown(item);
            return (
              <div key={item.label} className="number">
                <b>
                  <span data-count={shown.value} data-decimals={shown.decimals || undefined}>
                    {shown.value.toFixed(shown.decimals)}
                  </span>
                  <em>{item.suffix}</em>
                </b>
                <span>{item.label}</span>
                {item.growth && <LiveTotal growth={item.growth} />}
              </div>
            );
          })}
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
              </article>
            ))}
          </div>
          <p className="kicker steps-kicker" data-reveal>{data.approach.title}</p>
          <ol className="steps" data-reveal="row">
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

      {/* -------------------------------------------------------------- career */}
      <section ref={refs.career} className="scene career" data-track="CAREER">
        <div className="wrap">
          <p className="kicker" data-reveal>Where I've worked</p>
          <h2 data-split="words">Five years of shipping, for others and for myself.</h2>
          <ol className="timeline">
            {careerRoles.map((role) => (
              <li key={role.org} data-reveal>
                <span className={`timeline-when${isCurrent(role.period) ? ' is-current' : ' is-past'}`}>{formatPeriod(role.period)}</span>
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

      {/* ---------------------------------------------------------------- work */}
      <section ref={refs.work} id="work" className="scene work" data-track="WORK">
        <WorkAgents agents={workAgents} sectionRef={refs.work} />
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
        <LoopRing loop={data.loop} sectionRef={refs.loop} />
      </section>

      {/* -------------------------------------------------------------- beyond */}
      <section ref={refs.beyond} className="scene beyond" data-track="BEYOND">
        <div className="wrap">
          <p className="kicker" data-reveal>Beyond code</p>
          <h2 data-split="words">I draw, paint, take photos and play.</h2>
        </div>
        <div ref={refs.beyondBody}>
          <div className="wrap beyond-art">
            <div className="beyond-wall" data-reveal="row">
              {art.slice(0, 8).map((item, index) => (
                <button
                  key={item.title}
                  type="button"
                  className="wall-item"
                  onClick={() => {
                    track('ART_ITEM', 'CLICK', `HOME:${item.title}`);
                    setViewing(index);
                  }}
                  aria-label={`View ${item.title}`}
                >
                  <img src={item.thumb} alt={item.title} loading="lazy" />
                  <span>
                    {item.title}
                    <small>{item.medium}</small>
                  </span>
                </button>
              ))}
            </div>
            <div className="beyond-more">
              <Link to="/hobbies#art" className="btn btn-ghost">
                All {art.length} artworks <Icon name="arrow" size={16} />
              </Link>
            </div>
          </div>
          <div className="wrap">
            <div className="beyond-play" data-reveal>
              <div className="beyond-play-text">
                <p className="beyond-play-tag">
                  <Icon name="play" size={12} /> Gaming
                </p>
                <h3>{data.gaming.channel}</h3>
                <p className="beyond-play-line">{data.gaming.line}</p>
                <p className="beyond-play-stats">
                  <span>
                    <b>{clips.count || data.gaming.stats.videos}</b> videos
                  </span>
                  <span>
                    <b>{shortCount(clips.views || data.gaming.stats.views)}</b> views
                  </span>
                </p>
                <Link to="/hobbies#gaming" className="btn btn-ghost">
                  The gaming videos <Icon name="arrow" size={16} />
                </Link>
              </div>
              <div className="beyond-clips">
                {clips.top.map((video) => (
                  <a
                    key={video.video_url}
                    href={video.video_url}
                    target="_blank"
                    rel="noreferrer"
                    className="beyond-clip"
                    onClick={() => track('GAMING_VIDEO', 'CLICK', `HOME:${video.video_title}`)}
                  >
                    <span className="beyond-clip-thumb">
                      <img src={video.video_thumbnail} alt="" loading="lazy" />
                      <i>
                        <Icon name="play" size={14} />
                      </i>
                    </span>
                    <span className="beyond-clip-title">{video.video_title}</span>
                    <small>{shortCount(video.video_view_count)} views</small>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
        {viewing !== null && (
          <PhotoViewer
            photos={art.map((item) => ({ src: item.image, thumb: item.thumb, title: item.title, caption: item.medium }))}
            index={viewing}
            onIndex={setViewing}
            onClose={() => setViewing(null)}
          />
        )}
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
                    // Offered first, not sent: the visitor asks it, or something else.
                    openAgent('panel', { questions: [question, ...data.syncbot.suggestions.filter((other) => other !== question)] });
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
