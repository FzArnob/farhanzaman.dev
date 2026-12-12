/**
 * The two suggestions under every SyncBot answer, always two, in this order:
 *
 *   1. about the site's owner, following from the question and the answer
 *      (his work, a project the answer named, how he works);
 *   2. a curiosity hook: a surprising, true story from technology or science,
 *      the kind of question people want to click.
 *
 * The model is asked for exactly these (syncbot-worker/src/persona.ts), but a
 * model may copy the format's placeholder ("question"), give one, give none
 * (grounded web answers carry none), or give two of a kind. So its picks are
 * cleaned and sorted here, and any slot still empty is filled from the context
 * or from a list of well-documented stories. Nothing already asked or already
 * suggested in the chat is suggested again.
 */

export interface FollowupContext {
  /** The visitor's question and the answer it got. */
  question: string;
  answer: string;
  firstName: string;
  projects: { name: string; slug: string }[];
  /** What this chat has already asked and suggested, to avoid repeats. */
  seen: string[];
}

/** The format's own words, copied instead of filled in. */
const PLACEHOLDER = /^(?:<[^>]*>|\[[^\]]*\]|question\s*\d*|questions?|q\d*|follow-?ups?|first|second|next question|another question|\.{3}|…)\??$/i;

/** Questions to the visitor, not from them: as a suggestion they would only start a loop. */
const ASKS_THE_VISITOR =
  /^(would|do|did|are|were|shall|should|could|may|have)\s+(you|i)\b|^(want|wanna|need|like) (to|me|more|a|an|some)\b|^is there anything\b|\b(you(?:'d| would)? like|you want|you need|interests? you|you(?:'re| are)? (?:interested|curious)|you prefer|for you)\b/i;

/** True stories, documented well enough to answer without inventing anything. */
const HOOKS = [
  'Why did a units mix-up cost NASA a $125 million Mars orbiter?',
  'How did Knight Capital lose $440 million in 45 minutes?',
  'Why did the Ariane 5 rocket explode 37 seconds after launch?',
  'How did one man buy google.com for just $12?',
  'Why will some computers think it is 1901 in the year 2038?',
  'How did a single line of code knock out AT&T’s phone network in 1990?',
  'Why did a leap second crash Reddit and other sites in 2012?',
  'How did a moth become the first real computer bug?',
  'How did rounding errors halve the Vancouver Stock Exchange index?',
  'How did Stuxnet secretly wreck Iran’s nuclear centrifuges?',
  'How did AlphaFold crack a 50-year-old puzzle in biology?',
  'Why can’t computers make truly random numbers on their own?',
  'How could quantum computers break the encryption we use today?',
  'Why did the Y2K bug cost the world billions if nothing broke?',
  'How was Toy Story 2 nearly deleted by a single command?',
  'How did one mistyped command take down much of Amazon’s cloud in 2017?',
  'How did one faulty update crash 8.5 million Windows computers in 2024?',
  'Why was the internet’s very first message just “LO”?',
  'Why did someone pay 10,000 bitcoin for two pizzas?',
  'How did scientists take the first photo of a black hole?',
];

const norm = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** One suggestion, tidied: no numbering, quotes or markdown; a question mark at the end. */
function clean(raw: string): string | null {
  let text = raw
    .replace(/[`*_]/g, '')
    .replace(/^\s*(?:\d+[.)]|[-•])\s*/, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || PLACEHOLDER.test(text) || ASKS_THE_VISITOR.test(text)) return null;
  const words = text.split(' ').length;
  if (words < 3 || text.length > 160) return null;
  if (!/[?？]$/.test(text)) text = text.replace(/[.!。]+$/, '') + '?';
  return text;
}

/** Whether a suggestion is about the owner: his name, he/his/him, or one of his projects. */
function aboutOwner(text: string, ctx: FollowupContext): boolean {
  const lower = text.toLowerCase();
  if (ctx.firstName && lower.includes(ctx.firstName.toLowerCase())) return true;
  if (/\b(he|his|him|he's|he’s)\b/i.test(text)) return true;
  return ctx.projects.some((p) => p.name.length > 2 && lower.includes(p.name.toLowerCase()));
}

/** A question about the owner that follows from this exchange. */
function ownerFallback(ctx: FollowupContext, taken: Set<string>): string {
  const first = ctx.firstName || 'he';
  const said = `${ctx.question} ${ctx.answer}`.toLowerCase();
  const project = ctx.projects.find((p) => p.name.length > 2 && said.includes(p.name.toLowerCase()));
  const options: string[] = [];
  if (project) {
    options.push(
      `What was the hardest part of building ${project.name}?`,
      `Which technologies power ${project.name}?`,
      `What problem does ${project.name} solve?`
    );
  }
  if (/\b(ai|llm|model|agent|gpt|machine learning)\b/.test(said)) options.push(`How does ${first} use AI in real products?`);
  if (/\b(job|work|career|hire|role|company|experience)\b/.test(said)) options.push(`What kind of role is ${first} looking for next?`);
  options.push(
    `What is ${first} building right now?`,
    `Which project is ${first} proudest of?`,
    `How does ${first} approach a new project?`,
    `What makes ${first} different as an engineer?`,
    `Which technologies does ${first} know best?`,
    `How did ${first} get into software?`,
    `What does a working day look like for ${first}?`
  );
  // A long chat: one of his projects it has not touched yet, in turn.
  const start = ctx.seen.length % Math.max(1, ctx.projects.length);
  for (let i = 0; i < ctx.projects.length; i++) {
    const p = ctx.projects[(start + i) % ctx.projects.length];
    options.push(`What problem does ${p.name} solve?`, `Which technologies power ${p.name}?`);
  }
  return options.find((q) => !taken.has(norm(q))) ?? options[0];
}

/** A curiosity hook not yet seen in this chat, varied by where the chat is. */
function hookFallback(ctx: FollowupContext, taken: Set<string>): string {
  const start = (ctx.seen.length * 7 + ctx.question.length) % HOOKS.length;
  for (let i = 0; i < HOOKS.length; i++) {
    const hook = HOOKS[(start + i) % HOOKS.length];
    if (!taken.has(norm(hook))) return hook;
  }
  return HOOKS[start];
}

/** Exactly two suggestions: [about the owner, a curiosity hook]. */
export function pickFollowups(raw: string[], ctx: FollowupContext): [string, string] {
  const taken = new Set([ctx.question, ...ctx.seen].map(norm));
  const fresh: string[] = [];
  for (const item of raw) {
    const text = clean(item);
    if (text && !taken.has(norm(text)) && !fresh.some((f) => norm(f) === norm(text))) fresh.push(text);
  }
  const owner = fresh.find((q) => aboutOwner(q, ctx));
  const hook = fresh.find((q) => q !== owner && !aboutOwner(q, ctx));
  const first = owner ?? ownerFallback(ctx, taken);
  taken.add(norm(first));
  return [first, hook ?? hookFallback(ctx, taken)];
}
