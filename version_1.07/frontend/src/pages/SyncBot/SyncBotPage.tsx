import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icon/Icon';
import { Navbar } from '../../components/Navbar/Navbar';
import { PageShell } from '../../components/PageShell/PageShell';
import { useProfile } from '../../data/ProfileContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { usePageReveal } from '../../hooks/usePageReveal';
import {
  createEngine,
  detectDevice,
  streamReply,
  warmUp,
  type ChatEngine,
  type DeviceProfile,
} from '../../lib/syncbot/engine';
import {
  askCloud,
  cloudConfigured,
  CloudUnavailableError,
  DailyLimitError,
  fetchLimits,
  probeCloud,
  QuotaError,
  type CloudReply,
  type Limits,
  type Route,
} from '../../lib/syncbot/cloud';
import { buildDossier } from '../../lib/syncbot/knowledge';
import { fastAnswer, type ModelLocation } from '../../lib/syncbot/facts';
import {
  buildMessages,
  greeting,
  starterQuestions,
  type ChatTurn,
} from '../../lib/syncbot/prompt';
import {
  createSpeaker,
  detectVoiceSupport,
  primeVoices,
  startListening,
  METER_BARS,
  type ListenSession,
  type Speaker,
} from '../../lib/syncbot/voice';
import { RichText } from '../../components/SyncBot/RichText';
import { LimitsPanel } from '../../components/SyncBot/LimitsPanel';
import { SearchSuggestions } from '../../components/SyncBot/SearchSuggestions';
import { sync, track } from '../../lib/sync';

type Phase = 'linking' | 'ready' | 'error' | 'unsupported';

interface BootLine {
  id: number;
  text: string;
  /** Rendered dim once the next stage starts. */
  done: boolean;
}

/** A turn in the thread, plus what the page shows around it. */
interface Message extends ChatTurn {
  reply?: Omit<CloudReply, 'text'>;
  /** The visitor pressed Stop before it finished. */
  stopped?: boolean;
  /** A system notice (error, fallback) — never sent back as history. */
  notice?: boolean;
}

/** Boot messages unlocked as the real download progress crosses each threshold. */
const BOOT_STAGES: { at: number; text: string }[] = [
  { at: 0, text: 'handshake // gpu adapter acquired' },
  { at: 0.02, text: 'fetching neural weights' },
  { at: 0.35, text: 'weights streaming — shards inbound' },
  { at: 0.7, text: 'compiling gpu kernels' },
  { at: 0.93, text: 'warming inference pipeline' },
  { at: 0.999, text: 'link established' },
];

/**
 * Ambient text drifting behind the console. Deliberately meaningless as reading
 * material — it is texture, not copy, which is why it sits at ~5% opacity.
 */
const DRIFT_COLUMNS = [
  ['SYNC', 'TENSOR', 'LOCAL', 'SHARD', 'KERNEL', 'CACHE', 'TOKEN', 'GRAPH'],
  ['NEURAL', 'STREAM', 'DEVICE', 'WEIGHTS', 'SEARCH', 'VECTOR', 'INDEX', 'LAYER'],
  ['DOSSIER', 'INFER', 'GROUND', 'MATRIX', 'CONTEXT', 'PROMPT', 'DECODE', 'STATE'],
  ['RUNTIME', 'BUFFER', 'ATTEND', 'SIGNAL', 'MEMORY', 'EMBED', 'SAMPLE', 'LOGIT'],
];

/**
 * The horizontal crawl. Kept static per phase rather than mirroring the live
 * status text: the marquee loops on a percentage of its own width, so a caption
 * that changed every few hundred milliseconds would visibly jump each time.
 */
const TICKER_TEXT: Record<Phase, string> = {
  linking:
    'establishing neural link · streaming weights · compiling kernels · establishing neural link · ',
  ready:
    'nothing you type here leaves this tab · every answer is generated on your own gpu · ',
  error: 'link dropped · the whole story is still on the site · link dropped · ',
  unsupported: 'no neural link here · the whole story is still on the site · ',
};

/** The ready-state crawl when answers come from the cloud core, not this tab. */
const CLOUD_TICKER =
  'ask about his work · or anything else · live web search · maths and code · no account, no history kept · ';

const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** One bar per loudness sample the meter keeps; heights come from the mic. */
const WAVE_BARS = Array.from({ length: METER_BARS }, (_, bar) => bar);

/** How the answer was produced, shown above it. */
const ROUTE_BADGE: Record<Route, { icon: IconName; text: string }> = {
  instant: { icon: 'bolt', text: 'Instant' },
  profile: { icon: 'person', text: 'Profile' },
  general: { icon: 'sparkle', text: 'General' },
  web: { icon: 'globe', text: 'Web' },
};

const ACTIVITY_TEXT: Record<CloudReply['activity'], string> = {
  connecting: 'Connecting…',
  searching: 'Searching the web…',
  thinking: 'Thinking…',
  'running code': 'Running code…',
  writing: 'Writing…',
};

const SEARCHED_WITH: Record<string, string> = {
  google: 'Google Search',
  tavily: 'Tavily',
  brave: 'Brave Search',
  open: 'Wikipedia + DuckDuckGo',
};

/** Limits refresh this often while the panel is open. */
const LIMITS_POLL_MS = 20_000;

export function SyncBotPage() {
  const profile = useProfile();
  const { info } = profile;
  const ready = usePageReveal('syncbot');

  const [phase, setPhase] = useState<Phase>('linking');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('probing hardware');
  const [bootLines, setBootLines] = useState<BootLine[]>([]);
  const [errorText, setErrorText] = useState('');
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  /** Which model is answering: the cloud core first, this tab's GPU as the fallback. */
  const [backend, setBackend] = useState<ModelLocation | null>(null);
  const [cloudLabel, setCloudLabel] = useState('');

  const [turns, setTurns] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  /** Force a live web search on the next questions. */
  const [webMode, setWebMode] = useState(false);

  const [limits, setLimits] = useState<Limits | null>(null);
  const [limitsOpen, setLimitsOpen] = useState(false);

  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [copied, setCopied] = useState<number | null>(null);

  const engineRef = useRef<ChatEngine | null>(null);
  const startedRef = useRef(false);
  const stageRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const aliveRef = useRef(true);
  const sessionRef = useRef<ListenSession | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const waveRef = useRef<HTMLSpanElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Pinned to the bottom unless the visitor has scrolled up to read. */
  const stickRef = useRef(true);

  const voice = useMemo(detectVoiceSupport, []);

  useDocumentTitle('SyncBot - ' + info.full_name);

  // Indexing 90 KB of profile JSON is cheap, but there is no reason to redo it per render.
  const dossier = useMemo(() => buildDossier(profile), [profile]);
  const where: 'cloud' | 'device' = backend === 'cloud' ? 'cloud' : 'device';
  const starters = useMemo(() => starterQuestions(info.first_name, where), [info.first_name, where]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      // Leaving the page must not leave the microphone open, the tab talking or a request running.
      sessionRef.current?.abort();
      speakerRef.current?.cancel();
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!voice.synthesis) return;
    primeVoices();
    const speaker = createSpeaker({
      onStart: () => aliveRef.current && setSpeaking(true),
      onEnd: () => aliveRef.current && setSpeaking(false),
    });
    speakerRef.current = speaker;
    return () => {
      speaker.cancel();
      speakerRef.current = null;
    };
  }, [voice.synthesis]);

  /** Opens (or reopens) the thread. Instant — the greeting is not generated. */
  const openThread = useCallback(
    (location: 'cloud' | 'device') => {
      setTurns([{ role: 'assistant', content: greeting(info.first_name, location), notice: true }]);
      setStreaming(false);
    },
    [info.first_name]
  );

  const pushBootLine = useCallback((text: string) => {
    setBootLines((lines) => {
      if (lines.some((line) => line.text === text)) return lines;
      return [
        ...lines.map((line) => ({ ...line, done: true })),
        { id: lines.length, text, done: false },
      ];
    });
  }, []);

  /**
   * Downloads and compiles the on-device model. The fallback path: used when the
   * cloud core is unreachable or out of allowance. `keepThread` is set when the
   * switch happens mid-conversation, so the visitor's thread survives it.
   */
  const bootLocal = useCallback(
    async (keepThread: boolean) => {
      setProgress(0);
      stageRef.current = 0;
      setStatusText('probing hardware');

      const detected = await detectDevice();
      if (!aliveRef.current) return;
      setDevice(detected);

      if (!detected.supported) {
        setPhase('unsupported');
        setErrorText(
          `SyncBot's cloud link is unavailable right now, and this browser cannot run the on-device model either. ${detected.reason ?? 'WebGPU is not available in this browser.'}`
        );
        startedRef.current = false;
        track(
          'syncbot',
          sync.features.syncbot_console,
          sync.activities.page_view,
          sync.actions.syncbot_unavailable
        );
        return;
      }

      pushBootLine(BOOT_STAGES[0].text);
      stageRef.current = 1;

      try {
        const loaded = await createEngine(detected, (report) => {
          if (!aliveRef.current) return;
          setProgress(report.progress || 0);
          setStatusText(report.text || '');
          while (
            stageRef.current < BOOT_STAGES.length &&
            (report.progress || 0) >= BOOT_STAGES[stageRef.current].at
          ) {
            pushBootLine(BOOT_STAGES[stageRef.current].text);
            stageRef.current += 1;
          }
        });
        if (!aliveRef.current) return;

        engineRef.current = loaded.engine;
        setProgress(1);
        pushBootLine(`dossier indexed — ${dossier.recordCount} records`);

        // Compile the decode kernels here, behind the boot animation, rather than
        // letting the visitor's first question pay for them.
        await warmUp(loaded.engine);
        if (!aliveRef.current) return;

        pushBootLine(BOOT_STAGES[BOOT_STAGES.length - 1].text);
        setBackend('device');
        setWebMode(false);
        setLimitsOpen(false);
        setPhase('ready');
        track(
          'syncbot',
          sync.features.syncbot_console,
          sync.activities.page_view,
          sync.actions.syncbot_ready
        );
        if (!keepThread) openThread('device');
      } catch (error) {
        if (!aliveRef.current) return;
        setPhase('error');
        setErrorText(
          error instanceof Error ? error.message : 'The model could not be loaded on this device.'
        );
        startedRef.current = false;
      }
    },
    [dossier.recordCount, openThread, pushBootLine]
  );

  /**
   * Opens the link: the cloud core when it answers its health check, otherwise
   * the on-device model. Runs at most once per page load (and again on Retry).
   */
  const connect = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;

    setPhase('linking');
    setProgress(0);
    setBootLines([]);
    setStatusText('contacting syncbot core');

    if (cloudConfigured()) {
      pushBootLine('handshake // edge core');
      const cloud = await probeCloud();
      if (!aliveRef.current) return;
      if (cloud) {
        setCloudLabel(cloud.label);
        if (cloud.limits) setLimits(cloud.limits);
        setBackend('cloud');
        setProgress(1);
        pushBootLine(`dossier indexed — ${dossier.recordCount} records`);
        pushBootLine(cloud.search ? 'live web search online' : 'web search resting — answering from memory');
        pushBootLine(BOOT_STAGES[BOOT_STAGES.length - 1].text);
        setPhase('ready');
        track(
          'syncbot',
          sync.features.syncbot_console,
          sync.activities.page_view,
          sync.actions.syncbot_ready
        );
        openThread('cloud');
        return;
      }
      pushBootLine('edge core unavailable — loading the on-device model');
    }

    await bootLocal(false);
  }, [bootLocal, dossier.recordCount, openThread, pushBootLine]);

  /** Mid-conversation fallback: the cloud failed, so load the model into this tab. */
  const switchToDevice = useCallback(() => {
    setBackend(null);
    setPhase('linking');
    setBootLines([]);
    pushBootLine('edge core unavailable — loading the on-device model');
    void bootLocal(true);
  }, [bootLocal, pushBootLine]);

  // Landing on /syncbot is intent enough — no second click before the link opens.
  useEffect(() => {
    void connect();
  }, [connect]);

  useEffect(() => {
    if (ready && phase === 'ready' && !streaming && !limitsOpen) inputRef.current?.focus();
  }, [ready, phase, streaming, limitsOpen]);

  useEffect(() => {
    const box = scrollRef.current;
    if (box && stickRef.current) box.scrollTop = box.scrollHeight;
  }, [turns, streaming]);

  // The composer grows with what is typed, up to a cap.
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 168)}px`;
  }, [draft, listening]);

  // Live limits: refreshed by every answer, and polled while the panel is open.
  useEffect(() => {
    if (!limitsOpen || backend !== 'cloud') return;
    let alive = true;
    const refresh = async () => {
      const latest = await fetchLimits();
      if (alive && latest) setLimits(latest);
    };
    void refresh();
    const timer = window.setInterval(refresh, LIMITS_POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [limitsOpen, backend]);

  const updateLast = useCallback((patch: Partial<Message>) => {
    setTurns((current) => {
      const next = [...current];
      next[next.length - 1] = { ...next[next.length - 1], ...patch };
      return next;
    });
  }, []);

  const ask = useCallback(
    async (question: string, viaVoice = false, base?: Message[]) => {
      const engine = engineRef.current;
      const trimmed = question.trim();
      const usable = backend === 'cloud' || (backend === 'device' && engine !== null);
      if (!usable || !trimmed || streaming) return;

      // A new question always silences the previous answer, and resets the
      // speaker's cursor whether or not this one will be read aloud.
      const speaker = speakerRef.current;
      speaker?.cancel();
      const voiced = viaVoice && speaker !== null;

      const thread = base ?? turns;
      setDraft('');
      setStreaming(true);
      stickRef.current = true;
      // Greeting and notices are UI copy, not real turns — they would only confuse the model.
      const history: ChatTurn[] = thread
        .filter((turn) => !turn.notice && turn.content.length > 0)
        .map(({ role, content }) => ({ role, content }));
      setTurns([
        ...thread,
        { role: 'user', content: trimmed },
        {
          role: 'assistant',
          content: '',
          reply:
            backend === 'cloud'
              ? { sources: [], queries: [], followups: [], activity: webMode ? 'searching' : 'connecting' }
              : undefined,
        },
      ]);
      track(
        'syncbot',
        sync.features.syncbot_console,
        sync.activities.submit,
        viaVoice ? sync.actions.syncbot_voice_question : sync.actions.syncbot_question
      );

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        if (backend === 'device') {
          // Looked-up answers short-circuit the model entirely: no prefill, no
          // decode, no chance of a hallucinated date. See lib/syncbot/facts.ts.
          const looked = fastAnswer({
            profile,
            dossier,
            question: trimmed,
            history,
            modelLabel: device?.tier === 'light' ? 'a 360M language model' : 'a 0.5B language model',
            where: 'device',
          });
          if (looked) {
            if (voiced) speaker?.speak(looked);
            updateLast({ content: looked });
            return;
          }

          const final = await streamReply(
            engine as ChatEngine,
            buildMessages(dossier, history, trimmed, info.full_name, info.first_name),
            (text) => {
              if (!aliveRef.current || controller.signal.aborted) return;
              if (voiced) speaker?.push(text);
              updateLast({ content: text });
            }
          );
          if (!aliveRef.current) return;
          if (voiced) speaker?.finish(final.trim());
          updateLast({ content: final.trim(), stopped: controller.signal.aborted || undefined });
          return;
        }

        // The cloud core builds the prompt and picks the route itself.
        const final = await askCloud(trimmed, history, { web: webMode, signal: controller.signal }, (reply) => {
          if (!aliveRef.current) return;
          // Speaking sentence-by-sentence as they land, rather than waiting for
          // the full answer, keeps a spoken reply from starting seconds late.
          if (voiced) speaker?.push(reply.text);
          const { text, ...rest } = reply;
          updateLast({ content: text, reply: rest });
          if (reply.limits) setLimits(reply.limits);
        });
        if (!aliveRef.current) return;
        if (voiced) speaker?.finish(final.text);
        const { text, ...rest } = final;
        updateLast({
          content: text || (controller.signal.aborted ? '' : 'No answer came back — try asking again.'),
          reply: rest,
          stopped: controller.signal.aborted || undefined,
        });
      } catch (error) {
        if (!aliveRef.current) return;
        speaker?.cancel();
        if (controller.signal.aborted) {
          updateLast({ stopped: true });
          return;
        }
        if (error instanceof DailyLimitError) {
          if (error.limits) setLimits(error.limits);
          updateLast({ content: error.message, notice: true, reply: undefined });
          return;
        }
        if (error instanceof QuotaError || error instanceof CloudUnavailableError) {
          if (error instanceof QuotaError && error.limits) setLimits(error.limits);
          updateLast({
            content:
              error instanceof QuotaError
                ? 'Every free cloud core has used its allowance for now, so I am moving into your browser instead. Ask that again once I am loaded — it will be about his profile only.'
                : 'I lost contact with the cloud core, so I am moving into your browser instead. Ask that again once I am loaded.',
            notice: true,
            reply: undefined,
          });
          switchToDevice();
          return;
        }
        updateLast({
          content: `Signal lost — ${error instanceof Error ? error.message : 'generation failed'}. Try asking again.`,
          notice: true,
          reply: undefined,
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (aliveRef.current) setStreaming(false);
      }
    },
    [
      backend,
      device?.tier,
      dossier,
      info.first_name,
      info.full_name,
      profile,
      streaming,
      switchToDevice,
      turns,
      updateLast,
      webMode,
    ]
  );

  /** Stops the answer being written; what has arrived stays. */
  const stop = useCallback(() => {
    abortRef.current?.abort();
    if (backend === 'device') engineRef.current?.interruptGenerate();
    speakerRef.current?.cancel();
  }, [backend]);

  /** Asks the last question again, replacing its answer. */
  const regenerate = useCallback(() => {
    if (streaming) return;
    const lastUser = turns.map((turn) => turn.role).lastIndexOf('user');
    if (lastUser < 0) return;
    void ask(turns[lastUser].content, false, turns.slice(0, lastUser));
  }, [ask, streaming, turns]);

  const copyAnswer = useCallback((index: number, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(index);
      window.setTimeout(() => aliveRef.current && setCopied((value) => (value === index ? null : value)), 1400);
    });
  }, []);

  // The listening session captures `ask` for as long as the mic is open, so it
  // reads the current one from a ref rather than closing over a stale copy.
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  }, [ask]);

  // getUserMedia makes starting a session async, so a second tap can land before
  // the first one has a session to abort. The token retires that orphan.
  const listenTokenRef = useRef(0);

  const stopListening = useCallback(() => {
    listenTokenRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    setListening(false);
    setHeard('');
  }, []);

  const toggleListening = useCallback(async () => {
    if (listening) {
      stopListening();
      return;
    }
    if (streaming) return;

    // Barge-in: talking over the previous answer stops it.
    speakerRef.current?.cancel();
    setVoiceError('');
    setHeard('');
    setListening(true);
    const token = (listenTokenRef.current += 1);

    try {
      const session = await startListening({
        onLevel: (levels) => {
          // Each bar carries its own level, written straight onto the element.
          // Going through React state would re-render the page at 60fps.
          const bars = waveRef.current?.children;
          if (!bars) return;
          for (let i = 0; i < bars.length && i < levels.length; i += 1) {
            (bars[i] as HTMLElement).style.setProperty('--syncbot-level', levels[i].toFixed(2));
          }
        },
        onInterim: (text) => aliveRef.current && setHeard(text),
        onFinal: (text) => {
          if (!aliveRef.current) return;
          sessionRef.current = null;
          setListening(false);
          setHeard('');
          void askRef.current(text, true);
        },
        onError: (message) => aliveRef.current && setVoiceError(message),
        onEnd: () => {
          // Recognition closes itself after a pause. If no final result arrived
          // the panel still has to come back down.
          if (!aliveRef.current) return;
          sessionRef.current = null;
          setListening(false);
        },
      });

      // Retired while getUserMedia was still resolving — drop it on the floor.
      if (listenTokenRef.current !== token || !aliveRef.current) {
        session.abort();
        return;
      }
      sessionRef.current = session;
    } catch (error) {
      if (!aliveRef.current) return;
      setListening(false);
      setVoiceError(error instanceof Error ? error.message : 'Voice input is unavailable.');
    }
  }, [listening, stopListening, streaming]);

  /** Start over — including a freshly worded opening line. */
  const resetThread = useCallback(() => {
    if (streaming || phase !== 'ready') return;
    stopListening();
    speakerRef.current?.cancel();
    track(
      'syncbot',
      sync.features.syncbot_console,
      sync.activities.click,
      sync.actions.syncbot_reset
    );
    openThread(where);
  }, [openThread, phase, stopListening, streaming, where]);

  const percent = Math.round(progress * 100);
  const lastIndex = turns.length - 1;
  const cloud = backend === 'cloud';

  return (
    <PageShell ready={ready}>
      <Navbar />
      <main className="syncbot-page">
        {/* --- ambient background: grid, aurora and drifting type ---------- */}
        <div className="syncbot-ambient" aria-hidden="true">
          <span className="syncbot-aurora syncbot-aurora-a"></span>
          <span className="syncbot-aurora syncbot-aurora-b"></span>
          <span className="syncbot-mesh"></span>
          <div className="syncbot-drift">
            {DRIFT_COLUMNS.map((words, column) => (
              <div className="syncbot-drift-col" key={column}>
                <div className="syncbot-drift-run">
                  {/* Two identical halves, each taller than the viewport, so the
                      -50% translate loops without ever exposing a seam. */}
                  {[0, 1].map((half) => (
                    <div className="syncbot-drift-half" key={half}>
                      {words.map((word) => (
                        <span key={word}>{word}</span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="syncbot-ticker">
            <div className="syncbot-ticker-run">
              {[0, 1].map((copy) => (
                <span key={copy}>
                  {phase === 'ready' && cloud ? CLOUD_TICKER : TICKER_TEXT[phase]}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* --- console ---------------------------------------------------- */}
        <section className="syncbot-console">
          {/* There is no visible title bar, but the page still needs a heading. */}
          <h1 className="syncbot-sr">SyncBot</h1>

          {phase === 'ready' && (
            <div className="syncbot-toolbar">
              {cloud && (
                <button
                  type="button"
                  className={`syncbot-reset ${limitsOpen ? 'active' : ''}`}
                  onClick={() => setLimitsOpen((open) => !open)}
                  title="Live usage limits"
                  aria-label="Live usage limits"
                  aria-pressed={limitsOpen}
                >
                  <Icon name="gauge" size={22} />
                </button>
              )}
              <button
                type="button"
                className="syncbot-reset"
                onClick={resetThread}
                disabled={streaming}
                title="Start over"
                aria-label="Start over"
              >
                <Icon name="refresh" size={23} />
              </button>
            </div>
          )}

          {phase === 'ready' && cloud && limitsOpen && (
            <LimitsPanel limits={limits} onClose={() => setLimitsOpen(false)} />
          )}

          {phase === 'linking' && (
            <div className="syncbot-boot">
              <div className="syncbot-reactor">
                <span className="syncbot-ring syncbot-ring-1"></span>
                <span className="syncbot-ring syncbot-ring-2"></span>
                <span className="syncbot-ring syncbot-ring-3"></span>
                <span className="syncbot-sweep"></span>
                <span className="syncbot-orbit syncbot-orbit-1">
                  <i></i>
                </span>
                <span className="syncbot-orbit syncbot-orbit-2">
                  <i></i>
                </span>
                <svg className="syncbot-gauge" viewBox="0 0 120 120" aria-hidden="true">
                  <circle className="syncbot-gauge-track" cx="60" cy="60" r={RING_RADIUS} />
                  <circle
                    className="syncbot-gauge-value"
                    cx="60"
                    cy="60"
                    r={RING_RADIUS}
                    style={{
                      strokeDasharray: RING_LENGTH,
                      strokeDashoffset: RING_LENGTH * (1 - progress),
                    }}
                  />
                </svg>
                <span className="syncbot-core" aria-hidden="true"></span>
                <span className="syncbot-percent">
                  {percent}
                  <i>%</i>
                </span>
              </div>

              <div className="syncbot-bar" role="progressbar" aria-valuenow={percent}>
                <span className="syncbot-bar-fill" style={{ width: `${percent}%` }}></span>
              </div>

              <ul className="syncbot-log">
                {bootLines.map((line) => (
                  <li key={line.id} className={line.done ? 'done' : 'active'}>
                    <Icon name={line.done ? 'check' : 'chevron'} size={15} />
                    {line.text}
                  </li>
                ))}
              </ul>

              <p className="syncbot-status" role="status">
                {statusText || 'initialising…'}
              </p>
              {/* Only true of the on-device fallback; the cloud handshake has no download. */}
              {device && (
                <p className="syncbot-note">
                  <Icon name="lock" size={15} />A {device.downloadMB} MB model downloads once, then
                  your browser caches it — every later visit opens straight away. It runs on your
                  GPU, nothing is sent to a server.
                </p>
              )}
            </div>
          )}

          {(phase === 'unsupported' || phase === 'error') && (
            <div className="syncbot-fallback">
              <span className="syncbot-fallback-glyph">
                <Icon name="warning" size={40} />
              </span>
              <h2 className="syncbot-fallback-title">
                {phase === 'unsupported' ? 'No neural link on this device' : 'The link dropped'}
              </h2>
              <p className="syncbot-fallback-text">{errorText}</p>
              {device && !device.supported && (
                <p className="syncbot-fallback-text">
                  Everything SyncBot would have told you is on the site already.
                </p>
              )}
              <div className="syncbot-fallback-actions">
                <Link className="syncbot-chip" to="/about">
                  <Icon name="person" size={16} />
                  About {info.first_name}
                </Link>
                <Link className="syncbot-chip" to="/works">
                  <Icon name="work" size={16} />
                  His work
                </Link>
                <a
                  className="syncbot-chip"
                  href={info.resume_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="document" size={16} />
                  Resume
                </a>
                {phase === 'error' && (
                  <button
                    type="button"
                    className="syncbot-chip syncbot-chip-action"
                    onClick={() => void connect()}
                  >
                    <Icon name="refresh" size={16} />
                    Retry link
                  </button>
                )}
              </div>
            </div>
          )}

          {phase === 'ready' && (
            <>
              <div
                className="syncbot-thread"
                ref={scrollRef}
                onScroll={(event) => {
                  const box = event.currentTarget;
                  stickRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
                }}
              >
                {turns.map((turn, index) => {
                  const live = streaming && index === lastIndex;
                  const reply = turn.reply;
                  const badge = reply?.route ? ROUTE_BADGE[reply.route] : null;
                  const isAnswer = turn.role === 'assistant' && !turn.notice;
                  return (
                    <div key={index} className={`syncbot-turn syncbot-turn-${turn.role}`}>
                      <span className="syncbot-avatar">
                        <Icon name={turn.role === 'user' ? 'person' : 'bot'} size={17} />
                      </span>
                      <div className="syncbot-bubble">
                        {badge && (
                          <div className="syncbot-meta">
                            <span className={`syncbot-badge syncbot-badge-${reply!.route}`}>
                              <Icon name={badge.icon} size={12} />
                              {badge.text}
                            </span>
                            {reply!.label && <span className="syncbot-model">{reply!.label}</span>}
                            {reply!.searchedWith && (
                              <span className="syncbot-model">
                                via {SEARCHED_WITH[reply!.searchedWith] ?? reply!.searchedWith}
                              </span>
                            )}
                          </div>
                        )}

                        {live && turn.content.length === 0 ? (
                          <span className="syncbot-activity" role="status">
                            <span className="syncbot-thinking" aria-hidden="true">
                              <i></i>
                              <i></i>
                              <i></i>
                            </span>
                            {reply ? ACTIVITY_TEXT[reply.activity] : 'Thinking…'}
                            {reply?.queries.length ? (
                              <em className="syncbot-queries">“{reply.queries.join('”, “')}”</em>
                            ) : null}
                          </span>
                        ) : (
                          <RichText
                            content={turn.content}
                            trailing={live ? <span className="syncbot-caret" aria-hidden="true"></span> : null}
                          />
                        )}

                        {turn.stopped && <p className="syncbot-stopped">Stopped.</p>}

                        {reply && reply.sources.length > 0 && (
                          <ol className="syncbot-sources" aria-label="Sources">
                            {reply.sources.map((source, number) => (
                              <li key={source.url}>
                                <a href={source.url} target="_blank" rel="noreferrer" title={source.url}>
                                  <span className="syncbot-source-n">{number + 1}</span>
                                  <span className="syncbot-source-t">{source.title}</span>
                                  <Icon name="open_in_new" size={11} />
                                </a>
                              </li>
                            ))}
                          </ol>
                        )}

                        {/* Google requires its Search Suggestions next to grounded answers. */}
                        {reply?.searchHtml && <SearchSuggestions html={reply.searchHtml} />}

                        {isAnswer && !live && turn.content && index > 0 && (
                          <div className="syncbot-actions">
                            <button type="button" onClick={() => copyAnswer(index, turn.content)}>
                              <Icon name={copied === index ? 'check' : 'copy'} size={13} />
                              {copied === index ? 'Copied' : 'Copy'}
                            </button>
                            {index === lastIndex && (
                              <button type="button" onClick={regenerate} disabled={streaming}>
                                <Icon name="refresh" size={13} />
                                Regenerate
                              </button>
                            )}
                            {voice.synthesis && (
                              <button type="button" onClick={() => speakerRef.current?.speak(turn.content)}>
                                <Icon name="volume_up" size={13} />
                                Read aloud
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {!streaming && turns[lastIndex]?.reply?.followups.length ? (
                  <div className="syncbot-followups">
                    {turns[lastIndex].reply!.followups.map((question) => (
                      <button
                        key={question}
                        type="button"
                        className="syncbot-chip"
                        onClick={() => void ask(question)}
                      >
                        <Icon name="chevron" size={14} />
                        {question}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {turns.length <= 1 && !streaming && (
                <div className="syncbot-starters">
                  {starters.map((question) => (
                    <button
                      key={question}
                      type="button"
                      className="syncbot-chip"
                      onClick={() => void ask(question)}
                    >
                      <Icon name="sparkle" size={15} />
                      {question}
                    </button>
                  ))}
                </div>
              )}

              {(listening || speaking || voiceError) && (
                <div className={`syncbot-voice-note ${voiceError ? 'error' : ''}`} role="status">
                  <Icon
                    name={voiceError ? 'warning' : listening ? 'lock' : 'volume_up'}
                    size={15}
                  />
                  <span>
                    {voiceError ||
                      // SpeechRecognition hands the audio to the browser vendor.
                      // On the device path that is the one thing leaving the tab,
                      // and claiming otherwise would be a lie.
                      (listening
                        ? backend === 'device'
                          ? 'Your browser handles speech-to-text — this part is not on-device.'
                          : 'Your browser handles speech-to-text.'
                        : 'Speaking the answer…')}
                  </span>
                  {speaking && !listening && !voiceError && (
                    <button type="button" onClick={() => speakerRef.current?.cancel()}>
                      Stop
                    </button>
                  )}
                </div>
              )}

              <form
                className="syncbot-composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (streaming) stop();
                  else void ask(draft);
                }}
              >
                {listening ? (
                  /* The text field gives way to the meter — the visitor is
                     talking, so there is nothing to type into. */
                  <div className="syncbot-listen">
                    <span className="syncbot-listen-wave" ref={waveRef} aria-hidden="true">
                      {WAVE_BARS.map((bar) => (
                        <i key={bar} />
                      ))}
                    </span>
                    <span className={`syncbot-listen-text ${heard ? 'heard' : ''}`}>
                      {heard || 'Listening… speak now'}
                    </span>
                    <button
                      type="button"
                      className="syncbot-listen-stop"
                      onClick={stopListening}
                      aria-label="Cancel voice input"
                      title="Cancel"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="syncbot-field">
                    {cloud ? (
                      <button
                        type="button"
                        className={`syncbot-web ${webMode ? 'on' : ''}`}
                        onClick={() => setWebMode((on) => !on)}
                        aria-pressed={webMode}
                        title={webMode ? 'Live web search: on' : 'Search the web for the next answers'}
                        aria-label="Live web search"
                      >
                        <Icon name="globe" size={18} />
                      </button>
                    ) : (
                      <Icon name="bolt" size={18} className="syncbot-field-ico" />
                    )}
                    <textarea
                      ref={inputRef}
                      rows={1}
                      className="syncbot-input"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        // Enter sends; Shift+Enter is a new line (maths and code need them).
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          if (!streaming) void ask(draft);
                        }
                      }}
                      placeholder={
                        streaming
                          ? 'Generating…'
                          : cloud
                            ? webMode
                              ? 'Search the web and ask…'
                              : `Ask anything — or about ${info.first_name}…`
                            : `Ask about ${info.first_name}…`
                      }
                      aria-label="Your question"
                    />
                  </div>
                )}

                {voice.recognition && (
                  <button
                    type="button"
                    className={`syncbot-mic ${listening ? 'live' : ''}`}
                    onClick={() => void toggleListening()}
                    disabled={streaming}
                    title={listening ? 'Stop listening' : 'Ask by voice'}
                    aria-label={listening ? 'Stop listening' : 'Ask by voice'}
                    aria-pressed={listening}
                  >
                    <Icon name="mic" size={20} />
                  </button>
                )}

                {streaming ? (
                  <button type="submit" className="syncbot-send syncbot-stop" aria-label="Stop answering">
                    <Icon name="stop" size={18} />
                    <span className="syncbot-send-text">Stop</span>
                  </button>
                ) : (
                  <button type="submit" className="syncbot-send" disabled={listening || !draft.trim()}>
                    <Icon name="send" size={18} />
                    <span className="syncbot-send-text">Send</span>
                  </button>
                )}
              </form>
            </>
          )}
        </section>

        <p className="syncbot-foot">
          <Icon name="memory" size={14} />
          {backend === 'device'
            ? 'Runs on your device. No key, no server, no history kept.'
            : `${cloudLabel || 'Free cloud models'} + backups · free tiers may learn from messages, keep it non-private · no history kept`}
        </p>
      </main>
    </PageShell>
  );
}
