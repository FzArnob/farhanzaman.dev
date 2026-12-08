/**
 * Voice in and voice out for SyncBot.
 *
 * Input is the Web Speech API's SpeechRecognition; output is speechSynthesis.
 * Both ship with the browser, so voice adds nothing to the download the visitor
 * already paid for.
 *
 * PRIVACY: speechSynthesis is local, but SpeechRecognition is *not* — Chrome and
 * Edge stream the captured audio to their vendor's speech service. That is the
 * one part of this page that leaves the device, which is why the listening panel
 * says so out loud. Everything else (the model, the dossier, the answers) still
 * runs entirely on the visitor's GPU.
 *
 * lib.dom has no SpeechRecognition typings, so the slice this file uses is
 * declared below rather than pulling in a dependency for it.
 */

import { parseBlocks, type Span } from './richText';

interface RecognitionAlternative {
  transcript: string;
}

interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
}

interface RecognitionResultList {
  length: number;
  [index: number]: RecognitionResult;
}

interface RecognitionEvent {
  resultIndex: number;
  results: RecognitionResultList;
}

interface RecognitionErrorEvent {
  error: string;
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export interface VoiceSupport {
  recognition: boolean;
  synthesis: boolean;
}

export function detectVoiceSupport(): VoiceSupport {
  return {
    recognition: recognitionCtor() !== null,
    synthesis: typeof window !== 'undefined' && 'speechSynthesis' in window,
  };
}

/** Recognition error codes, phrased for someone who is not debugging a browser. */
const ERROR_TEXT: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it from the address bar, then try again.',
  'service-not-allowed': 'The browser would not start its speech service.',
  'audio-capture': 'No microphone was found on this device.',
  network: 'The browser speech service could not be reached.',
};

/**
 * Errors that are part of a normal session rather than a failure: a pause
 * long enough for the browser to give up ("no-speech"), or our own stop.
 * The session just carries on listening.
 */
const PASSING_ERRORS = new Set(['no-speech', 'aborted']);

/* ------------------------------------------------------------------- input */

/** Bars in the level meter. At METER_STEP_MS each, that is ~1.2s of history. */
export const METER_BARS = 20;

/** How often a fresh sample enters the meter and the older ones shuffle along. */
const METER_STEP_MS = 60;

/** One press listens for at most this long, then stops by itself. */
export const LISTEN_LIMIT_MS = 60_000;

export interface ListenHandlers {
  /** Recent 0..1 microphone loudness, one entry per meter bar, oldest first. */
  onLevel: (levels: number[]) => void;
  /**
   * What has been heard so far: `settled` will not change any more, `guess`
   * is the browser's best guess at the words still being spoken.
   */
  onText: (settled: string, guess: string) => void;
  /** A real failure (no mic, blocked, offline). Listening ends after it. */
  onError: (message: string) => void;
  /** Listening is over and the microphone is released. `text` is everything heard. */
  onEnd: (text: string) => void;
}

export interface ListenSession {
  /** Ends listening and keeps whatever was heard. */
  stop(): void;
  /** Throws it away. */
  abort(): void;
}

/**
 * Taps the microphone purely to drive the level meter. Recognition does not
 * expose loudness, and a panel that says "Listening…" without reacting to the
 * room gives the visitor no way to tell a dead mic from a quiet one.
 */
async function startMeter(onLevel: (levels: number[]) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new Ctor();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);

  const samples = new Uint8Array(analyser.fftSize);
  // Oldest bar first. Every step drops the leftmost one and appends the newest,
  // so the meter scrolls the way a recorder's waveform does.
  const history = new Array<number>(METER_BARS).fill(0);
  let peak = 0;
  let stepped = 0;
  let frame = 0;

  const tick = (now: number) => {
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const deviation = (samples[i] - 128) / 128;
      sum += deviation * deviation;
    }
    // Speech RMS sits around 0.05–0.2, so it needs scaling to fill the meter.
    peak = Math.max(peak, Math.min(1, Math.sqrt(sum / samples.length) * 4.5));

    // A bar is the loudest moment since the previous one rather than whichever
    // instant the frame landed on: one 5ms window per step would miss the peak
    // of most syllables and the meter would read far quieter than the room.
    if (now - stepped >= METER_STEP_MS) {
      stepped = now;
      history.shift();
      history.push(peak);
      peak = 0;
      onLevel(history);
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    source.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  };
}

export async function startListening(handlers: ListenHandlers): Promise<ListenSession> {
  const Ctor = recognitionCtor();
  if (!Ctor) throw new Error('This browser cannot listen. Type your question instead.');

  const recognition = new Ctor();
  recognition.lang = 'en-US';
  // Keep listening through pauses: the visitor ends it (or the minute does).
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  const join = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join(' ');

  // The browser can end a recognition run on its own (a long pause, its own
  // time limit). Each run starts afresh, so what earlier runs settled is kept here.
  let earlier = '';
  let settled = '';
  let guess = '';
  let stopped = false;
  let ended = false;
  let stopMeter: (() => void) | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    recognition.stop();
  };
  const limit = window.setTimeout(stop, LISTEN_LIMIT_MS);
  const finish = (keep: boolean) => {
    if (ended) return;
    ended = true;
    window.clearTimeout(limit);
    stopMeter?.();
    stopMeter = null;
    // A stop can land before the last words settle: keep the guess too.
    handlers.onEnd(keep ? join(earlier, settled, guess) : '');
  };

  recognition.onresult = (event) => {
    let done = '';
    let pending = '';
    for (let i = 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? '';
      if (result.isFinal) done = join(done, text);
      else pending = join(pending, text);
    }
    settled = done;
    guess = pending;
    handlers.onText(join(earlier, settled), guess);
  };

  recognition.onerror = (event) => {
    if (PASSING_ERRORS.has(event.error)) return;
    stopped = true;
    handlers.onError(ERROR_TEXT[event.error] ?? 'Voice input failed. Type your question instead.');
  };

  recognition.onend = () => {
    if (stopped) {
      finish(true);
      return;
    }
    // Ended by itself mid-session: carry what it heard and listen again.
    earlier = join(earlier, settled, guess);
    settled = '';
    guess = '';
    try {
      recognition.start();
    } catch {
      finish(true);
    }
  };

  // The meter is a nicety — if the raw mic tap fails, recognition still runs and
  // will report the real reason through onerror.
  stopMeter = await startMeter(handlers.onLevel).catch(() => null);
  recognition.start();

  return {
    stop,
    abort: () => {
      stopped = true;
      recognition.abort();
      finish(false);
    },
  };
}

/* ------------------------------------------------------------------ output */

let cachedVoice: SpeechSynthesisVoice | null | undefined;

/** getVoices() is empty until the list loads, so this is called early and re-run. */
export function primeVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    cachedVoice = undefined;
  });
}

function preferredVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  const voices = window.speechSynthesis.getVoices();
  // Still loading — do not cache the miss.
  if (!voices.length) return null;
  const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith('en'));
  cachedVoice =
    english.find((voice) => /natural|neural|google|samantha|aria|jenny/i.test(voice.name)) ??
    english[0] ??
    null;
  return cachedVoice;
}

export interface Speaker {
  /** Speaks any *complete* sentences in `text` that have not been spoken yet. */
  push(text: string): void;
  /** Speaks the remainder, closing punctuation or not. */
  finish(text: string): void;
  /**
   * Speaks a whole answer that arrived at once rather than streaming — the
   * looked-up replies in `facts.ts`. Chunked the same way a streamed answer
   * ends up being, because `finish()` alone would hand Chrome one long
   * utterance and Chrome drops those partway through.
   */
  speak(text: string): void;
  /** Silences everything queued and rewinds to the start of the next answer. */
  cancel(): void;
}

/** Titles and short forms whose full stop does not end a sentence. */
const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'md', 'st', 'jr', 'sr', 'prof', 'inc', 'ltd', 'etc',
  'vs', 'approx', 'fig', 'eg', 'ie', 'no',
]);

/** True when the full stop at `dot` closes an abbreviation rather than a sentence. */
function isAbbreviation(text: string, dot: number): boolean {
  let start = dot;
  while (start > 0 && /[A-Za-z]/.test(text[start - 1])) start -= 1;
  const word = text.slice(start, dot);
  if (!word) return false;
  // Two letters or fewer catches initials and Md./Dr./St. without a list.
  return word.length <= 2 || ABBREVIATIONS.has(word.toLowerCase());
}

/**
 * Finds the end of the last complete sentence after `from`.
 *
 * Requires whitespace after the terminator so a decimal ("3.5") stays whole, and
 * skips abbreviations so "Md. Farhan" is not read as two sentences. A full stop
 * that is still the final character waits for the next token rather than
 * guessing — `finish()` speaks whatever is left over.
 */
function lastSentenceEnd(text: string, from: number): number {
  for (let i = text.length - 2; i > from; i -= 1) {
    const char = text[i];
    if (char !== '.' && char !== '!' && char !== '?' && char !== '\n') continue;
    const next = text[i + 1];
    if (char !== '\n' && next !== ' ' && next !== '\n') continue;
    if (char === '.' && isAbbreviation(text, i)) continue;
    return i + 1;
  }
  return from;
}

/**
 * Splits forwards into one piece per sentence or line.
 *
 * `lastSentenceEnd` scans backwards for the newest boundary, which is what a
 * stream needs; a finished answer needs every boundary, in order.
 */
function splitSentences(text: string): string[] {
  const pieces: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char !== '.' && char !== '!' && char !== '?' && char !== '\n') continue;
    const next = text[i + 1];
    // Same tests as the streaming scanner: keep decimals and "Md." whole.
    if (char !== '\n' && next !== undefined && next !== ' ' && next !== '\n') continue;
    if (char === '.' && isAbbreviation(text, i)) continue;
    pieces.push(text.slice(start, i + 1));
    start = i + 1;
  }
  if (start < text.length) pieces.push(text.slice(start));

  return pieces.filter((piece) => piece.trim().length > 0);
}

/**
 * Speaks an answer as it streams.
 *
 * Chunking by sentence is not only about latency: Chrome silently drops a single
 * utterance that runs much past ~15 seconds, so one long answer handed over
 * whole would cut off mid-word.
 */
export function createSpeaker(handlers: { onStart: () => void; onEnd: () => void }): Speaker {
  let spoken = 0;
  let pending = 0;
  let announced = false;

  const finished = () => {
    pending -= 1;
    if (pending > 0 || !announced) return;
    announced = false;
    handlers.onEnd();
  };

  const enqueue = (chunk: string) => {
    const words = toSpeech(chunk);
    if (words.length < 2) return;

    const utterance = new SpeechSynthesisUtterance(words);
    const voice = preferredVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.onstart = () => {
      if (announced) return;
      announced = true;
      handlers.onStart();
    };
    utterance.onend = finished;
    utterance.onerror = finished;

    pending += 1;
    window.speechSynthesis.speak(utterance);
  };

  return {
    push(text) {
      const boundary = lastSentenceEnd(text, spoken);
      if (boundary <= spoken) return;
      enqueue(text.slice(spoken, boundary));
      spoken = boundary;
    },
    finish(text) {
      if (text.length > spoken) enqueue(text.slice(spoken));
      spoken = text.length;
    },
    speak(text) {
      for (const piece of splitSentences(text.slice(spoken))) enqueue(piece);
      spoken = text.length;
    },
    cancel() {
      window.speechSynthesis.cancel();
      spoken = 0;
      pending = 0;
      if (!announced) return;
      announced = false;
      handlers.onEnd();
    },
  };
}

function spansToSpeech(spans: Span[]): string {
  return spans
    .map((span) => {
      // Formulas are read as their source minus the backslashes; better than silence.
      if (span.kind === 'math') return span.tex.replace(/\\/g, ' ');
      if (span.kind !== 'entity') return span.text;
      if (span.type === 'email') {
        return span.label.replace(/@/g, ' at ').replace(/\./g, ' dot ');
      }
      if (span.type === 'phone') {
        // Read as digits. A synthesiser given "8801521581368" says
        // "eight trillion eight hundred and one billion…".
        const digits = span.label.replace(/\D/g, '').split('').join(' ');
        return span.label.includes('+') ? `plus ${digits}` : digits;
      }
      return span.label;
    })
    .join('');
}

/**
 * Turns a rendered answer back into something worth hearing: chips become their
 * labels, code blocks are dropped, and list items become sentences.
 */
export function toSpeech(content: string): string {
  const parts: string[] = [];

  for (const block of parseBlocks(content)) {
    // Code, formulas, tables and rules are for reading, not listening.
    if (block.kind === 'pre' || block.kind === 'math' || block.kind === 'table' || block.kind === 'rule') continue;
    if (block.kind === 'list') {
      for (const item of block.items) parts.push(spansToSpeech(item));
    } else {
      parts.push(spansToSpeech(block.spans));
    }
  }

  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    // Each block becomes its own sentence, but a heading or a "Details:" lead-in
    // already carries its punctuation — appending another gives "details:.".
    .map((part) => (/[.!?:;,]$/.test(part) ? part : `${part}.`))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
