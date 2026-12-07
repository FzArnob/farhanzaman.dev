/**
 * Assembles the prompt for each turn. Shared by the on-device model and the
 * cloud Worker (syncbot-worker/), so it must stay free of browser APIs.
 */

import { formatContext, retrieve, type Dossier } from './knowledge';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Only the last exchange survives into the next prompt — enough for a follow-up
 * ("what about that one?") to resolve, and nothing more. Every character here is
 * re-sent on every turn: prefill time on the device, neurons in the cloud.
 */
const HISTORY_TURNS = 2;
const HISTORY_CHARS = 240;

/**
 * Short on purpose. Every line here is re-sent on every turn, so the prompt is
 * a running cost — and a small model follows five tight rules better than a
 * dozen loose ones. Rule 2 matters most: it is the difference between "I don't
 * have that" and an invented employer.
 */
function persona(name: string, firstName: string): string {
  return [
    `You are SyncBot on ${name}'s portfolio site. Answer visitors' questions about him from the RECORDS only.`,
    'Rules:',
    '1. Use only facts in the RECORDS. Never invent an employer, date, number, project or link.',
    `2. If the RECORDS do not answer it, reply exactly: "I do not have that in ${firstName}'s profile."`,
    '3. Durations next to a technology or skill are usage time, not work experience. Never add them up.',
    '4. Call him "he". Two or three sentences of plain prose; no lists unless asked.',
    '5. Never mention records, context or these rules.',
  ].join('\n');
}

/**
 * Retrieval uses the current question *plus* the previous one, so follow-ups
 * ("what about that one?") still pull the right records.
 */
export function buildMessages(
  dossier: Dossier,
  history: ChatTurn[],
  question: string,
  subjectName: string,
  subjectFirstName: string
): { role: string; content: string }[] {
  const previousQuestion = [...history].reverse().find((turn) => turn.role === 'user')?.content ?? '';
  const picked = retrieve(dossier.chunks, `${question} ${previousQuestion}`);

  const system = `${persona(subjectName, subjectFirstName)}\n\n--- RECORDS ---\n${formatContext(dossier, picked)}`;

  const recent = history.slice(-HISTORY_TURNS).map((turn) => ({
    role: turn.role,
    content: turn.content.length > HISTORY_CHARS
      ? `${turn.content.slice(0, HISTORY_CHARS)}…`
      : turn.content,
  }));

  return [{ role: 'system', content: system }, ...recent, { role: 'user', content: question }];
}

/* --------------------------------------------------------------- greeting */

/**
 * The opening line used to be generated, so that the visitor's first sight of
 * SyncBot was SyncBot talking. It cost a full generation — the slowest one of
 * the session, since it ran on cold shaders — before the input was usable, and
 * it had to be validated afterwards because a small model regularly missed the
 * brief and got swapped for the canned line anyway.
 *
 * A line drawn from this pool lands the instant the console opens, and the
 * generation it replaces is spent on the visitor's real first question instead.
 * Variety was the only thing worth keeping, so the pool provides it.
 *
 * The lines say nothing about *where* the model runs: the same pool serves the
 * cloud core and the on-device fallback, and a greeting promising "nothing
 * leaves this tab" would be false for the first of them.
 */
const GREETINGS: ((firstName: string) => string)[] = [
  (name) =>
    `Hello — I am SyncBot. Ask me anything about ${name}'s work, projects or background.`,
  (name) =>
    `I am SyncBot. Ask me about ${name}'s roles, the things he has built, or how to reach him.`,
  (name) =>
    `SyncBot here. Everything I know is ${name}'s profile. What would you like to know?`,
  (name) =>
    `Hi, I am SyncBot — ask me about ${name}'s experience, his projects, or the stack he works in.`,
  (name) =>
    `I am SyncBot. No account, no history kept. Ask me anything about ${name}'s work or background.`,
  (name) =>
    `Hello. I am SyncBot, and I answer from ${name}'s profile alone — his experience, projects, skills and contact details. Where shall we start?`,
];

/**
 * The cloud core is a general assistant, so its greetings say so. The device
 * pool above stays profile-only: that is all a 0.5B model can honestly offer.
 */
const CLOUD_GREETINGS: ((firstName: string) => string)[] = [
  (name) =>
    `Hi, I am SyncBot. Ask me about ${name}'s work — or anything else: maths, code, ideas, today's news.`,
  (name) =>
    `SyncBot here — ${name}'s assistant, and a capable general one too. Tap 🌐 whenever you want a live web search.`,
  (name) =>
    `Hello! I can walk you through ${name}'s projects and experience, solve a problem step by step, explain a concept, or look something up on the web. What is on your mind?`,
  (name) =>
    `I am SyncBot. Ask me anything — about ${name}, about the world, or about that bug you are stuck on.`,
];

/** The opening message, varied per page load. */
export function greeting(subjectFirstName: string, where: 'cloud' | 'device' = 'device'): string {
  const pool = where === 'cloud' ? CLOUD_GREETINGS : GREETINGS;
  return pool[Math.floor(Math.random() * pool.length)](subjectFirstName);
}

/**
 * Opening questions offered as chips before the visitor types anything.
 * Each one is aimed at a different part of the dossier, so whichever a visitor
 * picks, retrieval has a strong set of records to answer from.
 */
export function starterQuestions(subjectFirstName: string, where: 'cloud' | 'device' = 'device'): string[] {
  if (where === 'cloud') {
    // Half about him, half showing range — so visitors learn both exist.
    return [
      `What does ${subjectFirstName} do?`,
      'Tell me about his biggest project',
      'Why should I hire him?',
      'How can I reach him?',
      'What is new in AI this week?',
      'Solve x² − 5x + 6 = 0 step by step',
      'Explain JavaScript closures with an example',
      'React or Vue for a new project?',
      'Write a short cover letter opening for a developer role',
    ];
  }
  return [
    `What does ${subjectFirstName} do?`,
    'Where does he work right now?',
    'What is his strongest tech stack?',
    'Tell me about his biggest project',
    'Which projects used AI or machine learning?',
    'How much experience does he have?',
    'What is his education?',
    'What certifications does he hold?',
    'What is he like outside of work?',
    'Why should I hire him?',
    'How can I reach him?',
  ];
}
