/**
 * SyncBot, the site's own agent. Closed, it is a mark in the bottom-right
 * corner; open, a chat panel; expanded, a full-screen chat with the visitor's
 * past conversations down the side. The whole conversation is sent with every
 * question, so switching model mid-chat keeps the thread.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  askCloud,
  BusyError,
  ChallengeError,
  cloudConfigured,
  CloudUnavailableError,
  DailyLimitError,
  fetchLimits,
  NetworkLimitError,
  QuotaError,
  resetTime,
  type Limits,
  type LimitRow,
} from '../../lib/syncbot/cloud';
import { collectMessage, type CollectMessage } from '../../lib/collect';
import { pickFollowups } from '../../lib/syncbot/followups';
import type { ChatTurn } from '../../lib/syncbot/prompt';
import { detectVoiceSupport, startListening, type ListenSession } from '../../lib/syncbot/voice';
import { usePortfolio } from '../data/portfolio';
import { lockScroll, reducedMotion } from '../motion/motion';
import { stage } from '../stage/director';
import { track } from '../track';
import { BOT_ACTS, BotMark, Icon, type BotAct } from '../ui/Icons';
import { RichText } from './RichText';
import {
  addMessage,
  clearInvite,
  deleteChat,
  ensureChat,
  getChat,
  newChat,
  selectChat,
  setMode,
  setModel,
  setWeb,
  truncateFrom,
  uid,
  updateMessage,
  useAgent,
  type Chat,
  type Message,
} from './store';

/** `writingsuggestions` is not in React's types yet; React passes it through as written. */
const NO_WRITING_SUGGESTIONS = { writingsuggestions: 'false' } as Record<string, string>;

const ACTIVITY: Record<string, string> = {
  connecting: 'Connecting',
  searching: 'Searching the web',
  thinking: 'Thinking',
  'running code': 'Running code',
  writing: 'Writing',
};

function history(chat: Chat | null): ChatTurn[] {
  if (!chat) return [];
  return chat.messages
    .filter((m) => !m.pending && !m.error && m.text.trim())
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }) as ChatTurn)
    // The worker keeps the last few turns and trims old answers; no need to send more.
    .slice(-8);
}

function errorText(error: unknown, first: string): string {
  if (error instanceof DailyLimitError) return `${error.message} You can still reach ${first} through the contact section.`;
  if (error instanceof NetworkLimitError) return `${error.message} You can still reach ${first} through the contact section.`;
  if (error instanceof ChallengeError) return `I couldn't confirm this browser (${error.message}). Please reload the page and try again.`;
  if (error instanceof BusyError) return "I'm answering a lot of people right now. Please try again in a few minutes.";
  if (error instanceof QuotaError) return `All my free models have used today's answers. They reset at midnight UTC: please come back then, or contact ${first} directly.`;
  if (error instanceof CloudUnavailableError) return `I can't reach my server right now (${error.message}). Please try again in a moment.`;
  if (error instanceof Error && /in a row/.test(error.message)) return 'That was a lot of questions in a row. Give me a minute, then ask again.';
  return `Something went wrong while answering. Please try again, or ask ${first} directly.`;
}

function timeAgo(at: number) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/* ----------------------------------------------------------------- models */

interface ModelOption {
  key: string;
  label: string;
  left?: number;
  limit?: number;
  /** Models sharing one allowance have the same pool, and the same usage. */
  pool: string;
  shared: boolean;
  tokens?: LimitRow['tokens'];
  requests?: LimitRow['requests'];
  state: LimitRow['state'];
}

function modelOptions(limits: Limits | null): ModelOption[] {
  if (!limits) return [];
  return limits.rows
    .filter((row: LimitRow) => row.group === 'core' && row.state !== 'off')
    .map((row) => ({
      key: row.key,
      label: modelName(row.label),
      left: row.left,
      limit: row.limit,
      pool: row.pool ?? row.key,
      shared: !!row.shared,
      tokens: row.tokens,
      requests: row.requests,
      state: row.state,
    }));
}

/** "GPT OSS 120B · Groq" → "GPT OSS 120B": the menu names models, not who runs them. */
function modelName(label: string): string {
  return label.split(' · ')[0];
}

const count = (value: number) => Math.round(value).toLocaleString('en');

/** Today's use against the limit: tokens where the allowance is in tokens, requests where it is in requests. */
function optionNote(option: ModelOption): string {
  let usage = '';
  if (option.requests) {
    usage = `${count(option.requests.used)} / ${count(option.requests.limit)} requests`;
    if (option.tokens?.used) usage += ` · ${count(option.tokens.used)} tokens`;
  } else if (option.tokens) {
    usage = option.tokens.limit
      ? `${count(option.tokens.used)} / ${count(option.tokens.limit)} tokens`
      : `${count(option.tokens.used)} tokens`;
  }
  if (option.shared) usage += ' (shared)';
  if (option.state === 'resting') usage += ' · used up until midnight UTC';
  if (option.state === 'cooling') usage += ' · busy, back in a minute';
  return usage.trim();
}

function ModelPicker({
  options,
  value,
  you,
  compact,
}: {
  options: ModelOption[];
  value: string;
  you?: Limits['you'];
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.key === value);
  const yours = you ? Math.max(you.limit - you.used, 0) : null;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (key: string) => {
    setModel(key);
    setOpen(false);
    track('AGENT', 'CLICK', `MODEL:${key || 'auto'}`);
  };

  return (
    <div className={`picker${compact ? ' is-compact' : ''}`} ref={ref}>
      <button
        type="button"
        className="picker-button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title={current ? current.label : 'Auto'}
      >
        {compact && <i className="live" />}
        <span className="picker-name">{current ? current.label : 'Auto'}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="picker-menu" role="menu">
          <button type="button" role="menuitem" className={!value ? 'is-on' : ''} onClick={() => pick('')}>
            <span>
              <b>Auto</b>
              <small>Picks the best free model with room left today</small>
            </span>
            {!value && <Icon name="check" size={15} />}
          </button>
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              role="menuitem"
              className={`${value === option.key ? 'is-on' : ''}${option.state === 'ready' ? '' : ' is-rest'}`}
              onClick={() => pick(option.key)}
            >
              <span>
                <b>{option.label}</b>
                <small>{optionNote(option)}</small>
              </span>
              {value === option.key && <Icon name="check" size={15} />}
            </button>
          ))}
          <div className="picker-foot">
            {yours !== null && (
              <>
                <span>{yours}</span> of {you!.limit} questions left today ·{' '}
              </>
            )}
            Switching keeps the conversation
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- messages */

function BotMessage({
  message,
  onFollowup,
  onRetry,
  canAsk,
}: {
  message: Message;
  onFollowup: (q: string) => void;
  onRetry: () => void;
  /** False once today's questions are used: follow-ups and retry are hidden. */
  canAsk: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const waiting = message.pending && !message.text;
  return (
    <div className={`msg msg-bot${message.error ? ' is-error' : ''}`}>
      <div className="msg-avatar">
        <BotMark size={22} busy={message.pending} />
      </div>
      <div className="msg-body">
        {waiting ? (
          <div className="msg-activity">
            {ACTIVITY[message.activity ?? 'connecting'] ?? 'Thinking'}
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : (
          <RichText content={message.text} trailing={message.pending ? <span className="caret" /> : null} />
        )}

        {!message.pending && message.sources && message.sources.length > 0 && (
          <div className="msg-sources">
            {message.sources.map((source, index) => (
              <a key={source.url} href={source.url} target="_blank" rel="noreferrer" title={source.url}>
                <b>{index + 1}</b>
                {source.title || new URL(source.url).hostname}
              </a>
            ))}
          </div>
        )}

        {!message.pending && (
          <div className="msg-tools">
            {message.label && <span className="msg-model">{message.label}</span>}
            {!message.error && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(message.text).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1400);
                  });
                }}
                aria-label="Copy answer"
              >
                <Icon name={copied ? 'check' : 'copy'} size={14} />
              </button>
            )}
            {message.error && canAsk && (
              <button type="button" className="msg-retry" onClick={onRetry}>
                Try again
              </button>
            )}
          </div>
        )}

        {canAsk && !message.pending && message.followups && message.followups.length > 0 && (
          <div className="msg-followups">
            {message.followups.map((question) => (
              <button key={question} type="button" onClick={() => onFollowup(question)}>
                {question}
                <Icon name="arrow" size={13} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ voice */

/**
 * What the microphone has heard, word by word: settled words in the text
 * colour, the browser's guess at the rest in grey. Each word fades in once,
 * when it first appears; a guess that settles just changes colour.
 */
function Heard({ settled, guess }: { settled: string; guess: string }) {
  const done = settled.split(/\s+/).filter(Boolean);
  const words = [...done, ...guess.split(/\s+/).filter(Boolean)];
  return (
    <div className="composer-heard" aria-live="polite">
      {words.length === 0 && <span className="composer-heard-hint">Listening… speak your question</span>}
      {words.map((word, index) => (
        <span key={index} className={index < done.length ? 'is-settled' : 'is-guess'}>
          {word}{' '}
        </span>
      ))}
    </div>
  );
}

/** Three bars beside the mic that move with the voice: the mic is live. */
function MicBars({ levels }: { levels: number[] }) {
  const n = levels.length;
  const at = (back: number) => (n > back ? levels[n - 1 - back] : 0);
  // The newest sample in the middle, two older ones either side: a small wave.
  const bars = [at(2), at(0), at(1)];
  return (
    <span className="mic-bars" aria-hidden="true">
      {bars.map((level, index) => (
        <i key={index} style={{ transform: `scaleY(${0.25 + Math.min(level, 1) * 0.75})` }} />
      ))}
    </span>
  );
}

/** Where the chat panel fills the whole screen (agent.css says the same). */
const NARROW = '(max-width: 760px)';

/* ------------------------------------------------------------------ agent */

export function Agent() {
  const data = usePortfolio();
  const { pathname } = useLocation();
  const agent = useAgent();
  const { mode, chats, activeId, model, web } = agent;
  const chat = chats.find((item) => item.id === activeId) ?? null;
  const onPage = pathname === '/syncbot';
  const [limits, setLimits] = useState<Limits | null>(null);
  // Whether `limits` includes this visitor's own count (it needs their pass).
  const [known, setKnown] = useState(false);
  /** Limits that came with the visitor's pass, so their own count is in them. */
  const showLimits = useCallback((value: Limits) => {
    setLimits(value);
    setKnown(true);
  }, []);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  // While listening: words that have settled (white) and the browser's guess at the rest (grey).
  const [heard, setHeard] = useState({ settled: '', guess: '' });
  const [voiceError, setVoiceError] = useState('');
  const [greeting, setGreeting] = useState(false);
  const [waving, setWaving] = useState(false);
  const [act, setAct] = useState<BotAct | null>(null);
  const [gaze, setGaze] = useState<{ x: number; y: number } | undefined>(undefined);
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 760);
  const abortRef = useRef<AbortController | null>(null);
  const listenRef = useRef<ListenSession | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);
  const voice = useMemo(() => detectVoiceSupport(), []);
  const options = modelOptions(limits);
  const first = data.person.first_name;
  // This visitor's questions left today, once the Worker has said. Their
  // network's shared cap can run out first (many people on one office line).
  const left = limits && known ? Math.max(limits.you.limit - limits.you.used, 0) : null;
  const shared = limits?.you.network;
  const networkSpent = !!shared && shared.used >= shared.limit;
  const spent = left === 0 || networkSpent;

  // The /syncbot page is the full view; leaving it puts the agent away.
  const wasOnPage = useRef(onPage);
  useEffect(() => {
    if (onPage) setMode('full');
    else if (wasOnPage.current) setMode('closed');
    wasOnPage.current = onPage;
  }, [onPage]);

  // On a narrow screen the panel fills the screen too. Whenever the chat covers
  // the page, the page stands still and only the chat scrolls.
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const onChange = () => setNarrow(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  const covers = mode === 'full' || (mode === 'panel' && narrow);
  /*
   * On a phone the chat is always the full view: the panel would fill the
   * screen anyway, so there is nothing to expand. Its chat list is a drawer
   * that starts closed and closes again whenever the view changes.
   */
  useEffect(() => {
    if (narrow && mode === 'panel') setMode('full');
  }, [narrow, mode]);
  useEffect(() => {
    if (narrow) setSidebar(false);
  }, [narrow, mode]);
  const closeDrawer = () => {
    if (narrow) setSidebar(false);
  };
  useEffect(() => {
    lockScroll(covers);
    document.documentElement.classList.toggle('agent-covers', covers);
    return () => {
      lockScroll(false);
      document.documentElement.classList.remove('agent-covers');
    };
  }, [covers]);

  useEffect(() => {
    if (mode !== 'closed') {
      // The site's numbers at once; the visitor's own count once the browser check has passed.
      let personal = false;
      void fetchLimits(false).then((value) => value && !personal && setLimits(value));
      void fetchLimits().then((value) => {
        personal = true;
        if (value) {
          setLimits(value);
          setKnown(true);
        }
      });
      window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 220);
    }
  }, [mode]);

  // Every visit: SyncBot waves twice from its corner and says hello in a
  // bubble, which goes after a few seconds (or when closed, or the chat opens).
  // On a phone the first screen has no room to spare, so the hello waits until
  // the visitor has scrolled past it, instead of landing on the buttons.
  useEffect(() => {
    const timers: number[] = [];
    const hello = (delay: number) => {
      timers.push(
        window.setTimeout(() => {
          setWaving(true);
          setGreeting(true);
        }, delay),
        window.setTimeout(() => setWaving(false), delay + 3300),
        window.setTimeout(() => setGreeting(false), delay + 7000)
      );
    };
    if (!window.matchMedia(NARROW).matches) {
      hello(800);
      return () => timers.forEach((timer) => window.clearTimeout(timer));
    }
    const onScroll = () => {
      if (window.scrollY < window.innerHeight * 0.8) return;
      window.removeEventListener('scroll', onScroll);
      hello(400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  /*
   * While it waits (on its corner button, or at the top of an empty chat),
   * SyncBot does something, then rests before the next: idle_gap_seconds for
   * the button and chat_idle_gap_seconds for the chat, in portfolio.json's
   * syncbot section (0 for none), counted from the end, so a long one is never cut:
   * waves, hops, strolls out and jumps back, dozes off, sits and looks at the
   * ground... Drawn from a shuffled bag, so every gesture comes round before
   * any repeats, and never the same one twice in a row. Not while the visitor
   * points at it (it waves then anyway), nor with reduced motion.
   */
  const emptyChat = !chat || chat.messages.length === 0;
  const idling = mode === 'closed' || emptyChat;
  const idleGap = mode === 'closed' ? (data.syncbot.idle_gap_seconds ?? 4) : (data.syncbot.chat_idle_gap_seconds ?? 3);
  useEffect(() => {
    if (!idling || reducedMotion || !(idleGap > 0)) return;
    const all = Object.keys(BOT_ACTS) as BotAct[];
    let bag: BotAct[] = [];
    let last: BotAct | null = null;
    const draw = (): BotAct => {
      if (!bag.length) {
        bag = [...all].sort(() => Math.random() - 0.5);
        // The new round never opens with the gesture that closed the last one.
        if (bag[0] === last) bag.push(bag.shift()!);
      }
      return bag.shift()!;
    };
    // Where the visitor's pointer last was, so "notice" can turn towards it.
    let pointer: { x: number; y: number } | null = null;
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') pointer = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    const REST = Math.min(idleGap, 600) * 1000;
    let timer = 0;
    const play = () => {
      // Hidden tab, or the visitor pointing at it: try again a little later.
      if (document.hidden || document.querySelector('.agent-launcher:hover, .agent-empty-bot:hover')) {
        timer = window.setTimeout(play, 1500);
        return;
      }
      const next = draw();
      last = next;
      if (next === 'notice') {
        const orb = document.querySelector('.agent-empty-bot, .agent-launcher-orb')?.getBoundingClientRect();
        if (orb && pointer) {
          const dx = pointer.x - (orb.left + orb.width / 2);
          const dy = pointer.y - (orb.top + orb.height / 2);
          const length = Math.hypot(dx, dy) || 1;
          setGaze({ x: dx / length, y: dy / length });
        } else {
          // No pointer (a phone): it looks up into the page.
          setGaze({ x: -0.6, y: -0.8 });
        }
      }
      setAct(next);
      timer = window.setTimeout(() => {
        setAct(null);
        timer = window.setTimeout(play, REST);
      }, BOT_ACTS[next]);
    };
    timer = window.setTimeout(play, REST);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onPointer);
      setAct(null);
    };
  }, [mode, idling, idleGap]);

  // Keep the newest words in view while they stream, unless the visitor scrolled up.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  });

  const send = useCallback(
    async (raw: string, options: { followup?: boolean } = {}) => {
      const question = raw.trim();
      if (!question || busy || spent) return;
      clearInvite();
      setInput('');
      const chatId = ensureChat(question);
      const current = getChat(chatId);
      const turns = history(current);
      const title = current?.title ?? question.slice(0, 60);
      const kind = options.followup ? 'FOLLOWUP' : web ? 'WEB' : 'ASK';
      addMessage(chatId, { id: uid(), role: 'user', text: question });
      const botId = uid();
      addMessage(chatId, { id: botId, role: 'bot', text: '', pending: true, activity: web ? 'searching' : 'connecting' });
      stickRef.current = true;
      setBusy(true);
      stage.burst();
      track('AGENT', 'ASK', `${kind}:${question.slice(0, 120)}`, { data: { chat: chatId } });
      // The conversation is kept for the site's owner too (the chat list says so).
      collectMessage({ chat: chatId, title, role: 'user', text: question, kind });
      const logAnswer = (answer: Omit<CollectMessage, 'chat' | 'title' | 'role'>) => {
        if (answer.text.trim()) collectMessage({ chat: chatId, title, role: 'bot', ...answer });
      };

      if (!cloudConfigured()) {
        updateMessage(chatId, botId, { pending: false, error: true, text: `I'm not connected on this copy of the site. Reach ${first} at ${data.contact.email}.` });
        setBusy(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const reply = await askCloud(question, turns, { web, model: model || undefined, signal: controller.signal }, (update) => {
          updateMessage(chatId, botId, {
            text: update.text,
            activity: update.activity,
            label: update.label && modelName(update.label),
            sources: update.sources,
            searched: !!update.searchedWith,
            pending: true,
          });
          if (update.limits) showLimits(update.limits);
        });
        // Always two suggestions under a finished answer: one about the owner, one curiosity hook.
        const seen = (getChat(chatId)?.messages ?? []).flatMap((m) => (m.role === 'user' ? [m.text] : m.followups ?? []));
        const followups =
          !controller.signal.aborted && reply.text.trim()
            ? pickFollowups(reply.followups, {
                question,
                answer: reply.text,
                firstName: first,
                projects: data.projects.map((p) => ({ name: p.name, slug: p.slug })),
                seen,
              })
            : [];
        updateMessage(chatId, botId, {
          text: reply.text || (controller.signal.aborted ? '_Stopped._' : ''),
          label: reply.label && modelName(reply.label),
          sources: reply.sources,
          followups,
          pending: false,
        });
        logAnswer({
          text: reply.text || (controller.signal.aborted ? '_Stopped._' : ''),
          model: reply.label ? modelName(reply.label) : undefined,
          web: !!reply.searchedWith,
          src: reply.sources.slice(0, 10).map((source) => ({ title: source.title, url: source.url })),
          fu: followups,
          stop: controller.signal.aborted,
        });
        if (reply.limits) showLimits(reply.limits);
      } catch (error) {
        if (controller.signal.aborted) {
          // What had streamed before the stop, as the visitor saw it.
          const partial = getChat(chatId)?.messages.find((m) => m.id === botId)?.text;
          updateMessage(chatId, botId, { pending: false, text: '_Stopped._' });
          logAnswer({ text: partial?.trim() ? partial : '_Stopped._', stop: true });
        } else {
          updateMessage(chatId, botId, { pending: false, error: true, text: errorText(error, first) });
          logAnswer({ text: errorText(error, first), err: true });
          if (error instanceof QuotaError || error instanceof DailyLimitError || error instanceof NetworkLimitError || error instanceof BusyError) {
            if (error.limits) showLimits(error.limits);
          }
        }
      } finally {
        abortRef.current = null;
        setBusy(false);
      }
    },
    [busy, spent, web, model, first, data.contact.email, data.projects]
  );

  // The day's count starts again at midnight UTC: ask for it fresh then.
  const resetsAt = limits?.you.resetsAt;
  useEffect(() => {
    if (!resetsAt) return;
    const wait = Math.min(Math.max(resetsAt - Date.now() + 3000, 1000), 24 * 3600 * 1000);
    const timer = window.setTimeout(() => void fetchLimits().then((value) => value && showLimits(value)), wait);
    return () => window.clearTimeout(timer);
  }, [resetsAt]);

  const stop = () => abortRef.current?.abort();

  const retry = () => {
    if (!chat) return;
    const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    truncateFrom(chat.id, lastUser.id);
    void send(lastUser.text);
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  };

  // Speaking fills the box; it never sends. The visitor reads it, edits it
  // if they like, and sends it themselves. A second press (or a minute) stops it.
  const toggleVoice = async () => {
    if (listening) {
      listenRef.current?.stop();
      return;
    }
    // Whatever was typed already stays, and the spoken words follow it.
    const before = input.trim();
    setVoiceError('');
    setHeard({ settled: before, guess: '' });
    setLevels([]);
    setListening(true);
    track('AGENT', 'CLICK', 'VOICE');
    try {
      listenRef.current = await startListening({
        onLevel: setLevels,
        onText: (settled, guess) => setHeard({ settled: [before, settled].filter(Boolean).join(' '), guess }),
        onError: setVoiceError,
        onEnd: (text) => {
          listenRef.current = null;
          setListening(false);
          setInput([before, text].filter(Boolean).join(' '));
          // The caret at the end, ready to edit or send.
          window.requestAnimationFrame(() => {
            const box = inputRef.current;
            if (!box) return;
            box.focus({ preventScroll: true });
            box.setSelectionRange(box.value.length, box.value.length);
          });
        },
      });
    } catch (error) {
      setListening(false);
      setVoiceError(error instanceof Error ? error.message : 'Voice input is not available here.');
    }
  };
  // Closing the chat (or leaving) drops the microphone.
  useEffect(() => {
    if (mode === 'closed') listenRef.current?.abort();
  }, [mode]);
  useEffect(() => () => listenRef.current?.abort(), []);

  // Grow the box with the question, up to a limit.
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 180)}px`;
  }, [input]);

  const close = () => {
    track('AGENT', 'CLICK', 'CLOSE');
    setMode(onPage ? 'full' : 'closed');
    if (onPage) window.history.length > 1 ? window.history.back() : (window.location.href = '/');
  };

  // Escape steps back: stops listening first, then full view to the panel,
  // then the panel away. On the /syncbot page the chat is the page, so it stays.
  useEffect(() => {
    if (mode === 'closed' || onPage) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('.viewer')) return; // the photo viewer has it
      event.preventDefault();
      if (listening) listenRef.current?.stop();
      else if (narrow && sidebar) setSidebar(false);
      else if (mode === 'full' && !narrow) setMode('panel');
      else {
        track('AGENT', 'CLICK', 'CLOSE_KEY');
        setMode('closed');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onPage, listening, narrow, sidebar]);

  const invite = agent.invite;
  const suggestions = invite?.questions ?? [...data.syncbot.suggestions, 'Explain how transformers work, simply', 'What is in the tech news today?'];

  /* -------------------------------------------------------------- render */

  if (mode === 'closed') {
    return (
      <div className="agent-dock">
        {greeting && (
          <div className="agent-hello" role="status">
            <button type="button" className="agent-hello-close" onClick={() => setGreeting(false)} aria-label="Dismiss">
              <Icon name="close" size={13} />
            </button>
            Hi, I'm <b>SyncBot</b> 👋
          </div>
        )}
        <button
          type="button"
          className="agent-launcher"
          onClick={() => {
            setGreeting(false);
            track('AGENT', 'CLICK', 'OPEN');
            setMode('panel');
          }}
          aria-label="Ask SyncBot"
        >
          <span className="agent-launcher-label" aria-hidden="true">
            Ask SyncBot
          </span>
          <span className="agent-launcher-orb">
            <span className="agent-launcher-glow" />
            <BotMark size={36} waving={waving} act={act} gaze={gaze} />
          </span>
        </button>
      </div>
    );
  }

  const full = mode === 'full';
  const empty = !chat || chat.messages.length === 0;

  return (
    <div className={`agent ${full ? 'agent-is-full' : 'agent-is-panel'}`} role="dialog" aria-label="SyncBot chat">
      {/* On a phone the chat list is a drawer over the chat: tapping beside it closes it. */}
      {full && sidebar && narrow && (
        <button type="button" className="agent-scrim" onClick={closeDrawer} aria-label="Close chats" tabIndex={-1} />
      )}
      {full && sidebar && (
        <aside className="agent-side" aria-label="Chats">
          <div className="agent-side-head">
            <BotMark size={26} />
            <b>SyncBot</b>
            <button
              type="button"
              className="agent-icon agent-side-close"
              onClick={() => setSidebar(false)}
              aria-label="Close chats"
              title="Close chats"
            >
              <Icon name={narrow ? 'close' : 'sidebar'} size={17} />
            </button>
          </div>
          <button
            type="button"
            className="agent-new"
            onClick={() => {
              newChat();
              track('AGENT', 'CLICK', 'NEW_CHAT');
              closeDrawer();
              inputRef.current?.focus();
            }}
          >
            <Icon name="plus" size={16} /> New chat
          </button>
          {/* Fixed above: the name and New chat. Below, one scrolling area from "Recent" down. */}
          <div className="agent-side-scroll" data-lenis-prevent>
            <p className="agent-history-label">Recent</p>
            <div className="agent-history">
              {chats.length === 0 && (
                <p className="agent-history-empty">Your chats are private. They're used only to answer you and to improve SyncBot.</p>
              )}
              {chats.map((item) => (
                <div key={item.id} className={`agent-history-item${item.id === activeId ? ' is-on' : ''}`}>
                  <button
                    type="button"
                    onClick={() => {
                      selectChat(item.id);
                      closeDrawer();
                    }}
                  >
                    <span>{item.title}</span>
                    <small>{timeAgo(item.updated)}</small>
                  </button>
                  <button type="button" className="agent-history-del" onClick={() => deleteChat(item.id)} aria-label="Delete chat">
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
            {options.length > 0 && (
              <div className="agent-quota">
                {/* The heading, with this visitor's own questions left today beside it. */}
                <div className="agent-usage-head">
                  <p className="agent-history-label">Usage today</p>
                  {left !== null && limits && (
                    <span
                      className={`agent-usage-you${spent ? ' is-spent' : ''}`}
                      title={`Your questions left today: ${left} of ${limits.you.limit}`}
                    >
                      <Icon name="chat" size={13} />
                      {left}/{limits.you.limit}
                    </span>
                  )}
                </div>
                {options.map((option) => {
                  const share = option.limit ? Math.max(0, Math.min(100, ((option.left ?? 0) / option.limit) * 100)) : 0;
                  const note = optionNote(option);
                  return (
                    <div key={option.key} className={`agent-quota-row is-${option.state}`}>
                      <div className="agent-quota-top">
                        <span>{option.label}</span>
                        <b>{option.limit ? `${Math.round(share)}% left` : ''}</b>
                      </div>
                      <i style={{ ['--q' as string]: `${share}%` }} />
                      {note && <small>{note}</small>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      )}

      <section className="agent-main">
        <header className="agent-head">
          {full ? (
            <button
              type="button"
              className={`agent-icon${sidebar ? ' is-on' : ''}`}
              onClick={() => setSidebar(!sidebar)}
              aria-label={sidebar ? 'Hide chats' : 'Show chats'}
              aria-expanded={sidebar}
              title={sidebar ? 'Hide chats' : 'Show chats'}
            >
              <Icon name="sidebar" size={18} />
            </button>
          ) : (
            // The model sits under the name, so even the longest one has the whole width.
            <div className="agent-id">
              <BotMark size={30} busy={busy} />
              <div className="agent-id-text">
                <div className="agent-id-name">
                  <b>SyncBot</b>
                  <small>{first}'s AI agent</small>
                </div>
                <ModelPicker options={options} value={model} you={known ? limits?.you : undefined} compact />
              </div>
            </div>
          )}
          {full && <ModelPicker options={options} value={model} you={known ? limits?.you : undefined} />}
          <div className="agent-actions">
            {!full && (
              <button
                type="button"
                className="agent-icon"
                onClick={() => {
                  newChat();
                  track('AGENT', 'CLICK', 'NEW_CHAT');
                }}
                aria-label="New chat"
                title="New chat"
              >
                <Icon name="plus" size={18} />
              </button>
            )}
            {/* Desktop only: a phone is always in the full view. */}
            {!onPage && !narrow && (
              <button
                type="button"
                className="agent-icon"
                onClick={() => {
                  track('AGENT', 'CLICK', full ? 'COLLAPSE' : 'EXPAND');
                  setMode(full ? 'panel' : 'full');
                }}
                aria-label={full ? 'Make smaller' : 'Full screen'}
                title={full ? 'Make smaller' : 'Full screen'}
              >
                <Icon name={full ? 'collapse' : 'expand'} size={17} />
              </button>
            )}
            <button type="button" className="agent-icon" onClick={close} aria-label="Close" title="Close">
              <Icon name="close" size={18} />
            </button>
          </div>
        </header>

        <div
          className="agent-scroll"
          ref={scrollRef}
          data-lenis-prevent
          onScroll={(event) => {
            const el = event.currentTarget;
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}
        >
          <div className="agent-thread">
            {empty ? (
              <div className="agent-empty">
                <span className="agent-empty-bot">
                  <BotMark size={full ? 64 : 40} act={act} gaze={gaze} />
                </span>
                {invite?.topic ? (
                  <>
                    <h3>Ask about {invite.topic}</h3>
                    <p>Pick a question, or ask your own below.</p>
                  </>
                ) : (
                  <>
                    <h3>How can I help?</h3>
                    {full ? (
                      <p>
                        I’m SyncBot, an AI agent created by {first}. I know his projects, work, development process, and career inside out.
                        I can also help with coding, maths, writing, and live web searches.
                      </p>
                    ) : (
                      // The side panel is small: the short version, so the start fits without scrolling.
                      <p>I’m SyncBot, {first}’s AI agent. Ask about his work, or anything else: code, maths, writing, the web.</p>
                    )}
                  </>
                )}
                <div className="agent-suggest">
                  {suggestions.slice(0, full ? 6 : 3).map((question) => (
                    <button key={question} type="button" disabled={spent} onClick={() => void send(question)}>
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chat!.messages.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="msg msg-user">
                    <div className="msg-bubble">{message.text}</div>
                  </div>
                ) : (
                  <BotMessage
                    key={message.id}
                    message={message}
                    onFollowup={(q) => void send(q, { followup: true })}
                    onRetry={retry}
                    canAsk={!spent}
                  />
                )
              )
            )}
          </div>
        </div>

        <footer className="agent-composer">
          {spent && (
            <div className="agent-spent" role="status">
              <b>{left === 0 ? `That's all ${limits!.you.limit} of today's questions.` : "Your network has used today's questions."}</b> They
              come back at {resetTime(limits)} your time. Until then you can reach {first} at{' '}
              <a href={`mailto:${data.contact.email}`}>{data.contact.email}</a>.
            </div>
          )}
          <div className={`composer${listening ? ' is-listening' : ''}${spent ? ' is-spent' : ''}`}>
            {voiceError && !listening && <p className="composer-voice-error">{voiceError}</p>}
            {listening ? (
              <Heard settled={heard.settled} guess={heard.guess} />
            ) : (
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                placeholder={spent ? `Back at ${resetTime(limits)}` : web ? 'Search the web and ask…' : `Ask about ${first}, or anything…`}
                disabled={spent}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onKey}
                aria-label="Your message"
                // Asks Edge and Chrome not to add their writing suggestions
                // (and the marks they draw) to the box; spellcheck stays on.
                {...NO_WRITING_SUGGESTIONS}
              />
            )}
            <div className="composer-row">
              <button
                type="button"
                className={`composer-chip${web ? ' is-on' : ''}`}
                onClick={() => {
                  setWeb(!web);
                  track('AGENT', 'CLICK', web ? 'WEB_OFF' : 'WEB_ON');
                }}
                aria-pressed={web}
              >
                <Icon name="globe" size={15} /> Search
              </button>
              {voice.recognition && (
                <button
                  type="button"
                  className={`composer-chip composer-mic${listening ? ' is-on' : ''}`}
                  onClick={() => void toggleVoice()}
                  aria-pressed={listening}
                  aria-label={listening ? 'Stop listening' : 'Speak'}
                  title={listening ? 'Stop listening' : 'Speak your question'}
                >
                  {listening && <MicBars levels={levels} />}
                  <Icon name="mic" size={15} />
                </button>
              )}
              <span className="composer-gap" />
              {busy ? (
                <button type="button" className="composer-send is-stop" onClick={stop} aria-label="Stop">
                  <Icon name="stop" size={14} />
                </button>
              ) : (
                <button type="button" className="composer-send" onClick={() => void send(input)} disabled={spent || listening || !input.trim()} aria-label="Send">
                  <Icon name="arrow-up" size={18} />
                </button>
              )}
            </div>
          </div>
          <p className="composer-note">
            {left !== null && !spent && (
              <>
                <span className="composer-left">
                  {left} of {limits!.you.limit} questions left today
                </span>{' '}
                ·{' '}
              </>
            )}
            SyncBot can make mistakes.
          </p>
        </footer>
      </section>
    </div>
  );
}
