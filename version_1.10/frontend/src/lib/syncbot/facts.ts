/**
 * Answers that are looked up, not generated.
 *
 * Three kinds of question are handled here instead of by the model:
 *
 *  - **Arithmetic** ("how many years of experience, with a breakdown"). This is
 *    what the console used to get spectacularly wrong: it read the month counts
 *    off the technology list, added them together, and reported the sum as a
 *    career total. The numbers are in profile.json and the sum is a subtraction
 *    of dates — there is nothing for a language model to contribute.
 *  - **Transcription** ("how do I reach him"). An email address or a phone
 *    number is only useful if it is exactly right, and small models drop digits.
 *  - **Questions about SyncBot itself**, which the dossier says nothing about,
 *    so the model would either refuse or invent.
 *
 * Everything else falls through to the model. These replies cost zero tokens
 * and land instantly, which is also why the most-asked questions now feel fast.
 *
 * In the cloud SyncBot is a general assistant, so the contact and experience
 * shortcuts fire only when the question is about *him*: "how do I write a
 * resume" or "what's Google's support email" must reach the model, not come
 * back as his contact card. That is what `aboutSubject` decides.
 */

import type { Profile } from '../../types/profile';
import {
  absoluteUrl,
  formatMonths,
  isOnTopic,
  tenures,
  totalExperienceMonths,
  type Dossier,
} from './knowledge';
import type { ChatTurn } from './prompt';

/** Said when the question has nothing to do with the profile. */
export function offTopicReply(firstName: string): string {
  return `That is outside what I know. I only hold ${firstName}'s profile — his roles and experience, projects, technologies, education, certifications and contact details. Ask me about any of those.`;
}

/* -------------------------------------------------------------- matchers */

const QUANTITY =
  /\b(how long|how many|how much|total|totals|overall|combined|altogether|breakdown|break it down|years?|yrs?|duration|tenure|seniority)\b/i;
const CAREER =
  /\b(experience|experienced|career|worked|working|work history|professional|profession|job|jobs|employment|employer|employers|role|roles|position|positions)\b/i;
/**
 * Named channels only. An earlier draft also matched "hire", which turned "why
 * should I hire him?" — a question that wants an argument — into a contact card.
 * Wanting to work with him is not the same as asking for his phone number.
 */
const CONTACT =
  /\b(contact|contacts|reach him|reach out|get in touch|email|e-mail|mail him|phone|resume|résumé|\bcv\b|linkedin|github|whatsapp)\b/i;
const SELF =
  /\b(who are you|what are you|your name|are you (a |an )?(bot|ai|human|real|person|robot|llm|model|chatgpt|gpt|claude|gemini)|what (model|llm|ai) (are|do)|which (model|llm) (are you|is this|do you use|powers you|runs you|answers)|what can you do|how do you work|are you online|do you (store|save|send|keep|record))\b/i;

/**
 * Guards the experience matcher. "How many years has he used React" is a
 * question about one technology, and its answer lives in that technology's own
 * record — sending back the whole career breakdown would be a non-sequitur.
 */
function namesSomethingSpecific(question: string, profile: Profile): boolean {
  const asked = question.toLowerCase();
  const named = [
    ...profile.expertises.map((item) => item.name),
    ...profile.projects.map((item) => item.name),
    ...profile.skills.map((item) => item.name),
  ];
  return named.some((name) => {
    const term = name.toLowerCase();
    return term.length > 2 && new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(asked);
  });
}

/* ------------------------------------------------------- who is "he"? */

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Name words that point at the site's owner: first, last, nick and full-name parts. */
function nameTerms(profile: Profile): string[] {
  const { info } = profile;
  return [
    ...new Set(
      [info.first_name, info.last_name, info.nick_name, ...info.full_name.split(/\s+/)]
        .map((value) => (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter((value) => value.length > 2 && !['md', 'mohammad', 'muhammad', 'mohammed'].includes(value))
    ),
  ];
}

const SITE_OWNER =
  /\b((owner|author|creator|maker|developer|builder) of (this|the) (site|website|portfolio|page)|who (made|built|created|owns|designed) (this|the|you)|this (guy|person|developer|engineer|portfolio))\b/i;
const PRONOUN = /\b(he|him|his|himself)\b/i;

function mentionsSubject(profile: Profile, text: string): boolean {
  const lower = text.toLowerCase();
  return (
    SITE_OWNER.test(text) ||
    nameTerms(profile).some((term) => new RegExp(`\\b${escape(term)}\\b`).test(lower))
  );
}

/**
 * A capitalised word, past the first, that appears nowhere in his profile —
 * "Elon Musk", "Messi". Profile names (his employers, projects) do not count.
 */
function mentionsOutsider(dossier: Dossier, text: string): boolean {
  const words = text.replace(/^\s*\S+/, '').match(/\b[A-Z][a-z]{2,}\b/g) ?? [];
  return words.some(
    (word) => !['The', 'What', 'Who', 'How', 'Why', 'When', 'Where', 'Which', 'And', 'But', 'Can', 'Tell'].includes(word) &&
      !dossier.chunks.some((chunk) => chunk.haystack.includes(word.toLowerCase()))
  );
}

/**
 * Is this question about the site's owner? True when it names him, or says
 * "he/his" and the most recent named person in the conversation is him — or no
 * one has been named at all, since on his site an unattached "he" means him.
 */
export function aboutSubject(input: {
  profile: Profile;
  dossier: Dossier;
  question: string;
  history?: ChatTurn[];
}): boolean {
  const { profile, dossier, question, history = [] } = input;
  if (mentionsSubject(profile, question)) return true;
  if (!PRONOUN.test(question)) return false;
  const recent = history
    .filter((turn) => turn.role === 'user')
    .map((turn) => turn.content)
    .reverse()
    .slice(0, 3);
  for (const text of recent) {
    if (mentionsSubject(profile, text)) return true;
    if (mentionsOutsider(dossier, text)) return false;
  }
  return true;
}

/** Names one of his projects or employers — "tell me about Pocketalk". */
export function namesProfileEntity(profile: Profile, question: string): boolean {
  const asked = question.toLowerCase();
  const names = [
    ...profile.projects.map((item) => item.name),
    ...profile.experiences.map((item) => item.institute_name),
  ];
  return names.some((name) => {
    const term = (name ?? '').toLowerCase().trim();
    return term.length > 3 && new RegExp(`\\b${escape(term)}`).test(asked);
  });
}

/* --------------------------------------------------------------- answers */

function experienceAnswer(profile: Profile): string {
  const { info, experiences } = profile;
  const roles = tenures(experiences);
  const total = formatMonths(totalExperienceMonths(experiences));

  const lines = roles.map(
    (role) =>
      `- **${role.position}** at ${role.employer} — ${role.span} · ${role.duration}${role.current ? ' and counting' : ''}`
  );

  return [
    `${info.first_name} has **${total}** of professional experience, across ${roles.length} roles:`,
    '',
    ...lines,
    '',
    'That total counts the roles themselves, so the gap between two of them is not included.',
  ].join('\n');
}

function contactAnswer(profile: Profile): string {
  const { info } = profile;

  // profile.json often repeats a value in the "alternative" field; listing the
  // same address twice reads as an error.
  const unique = (...values: (string | null | undefined)[]) => [
    ...new Set(values.map((value) => (value ?? '').trim()).filter(Boolean)),
  ];

  const lines: string[] = [];
  const push = (label: string, values: string[]) => {
    if (values.length) lines.push(`- ${label}: ${values.join(' · ')}`);
  };

  push('Email', unique(info.email, info.alternative_email));
  push('Phone', unique(info.phone, info.secondary_phone));
  push('LinkedIn', unique(info.linkedin_url));
  push('GitHub', unique(info.github_url));
  push('WhatsApp', unique(info.whatsapp_url));
  push('Resume', unique(absoluteUrl(info.resume_url, info.website_base_url)));

  return [
    `Here is how to reach ${info.first_name}:`,
    '',
    ...lines,
    '',
    info.address ? `He is based in ${info.address.trim()}.` : '',
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n')
    .trim();
}

function selfAnswer(firstName: string, modelLabel: string, where: ModelLocation): string {
  if (where === 'cloud') {
    return [
      `I am **SyncBot**, the AI assistant on ${firstName}'s site — answered by ${modelLabel}.`,
      '',
      `Ask me anything: ${firstName}'s work and projects, general knowledge, maths, code, writing. Turn on web search when you need today's facts, and switch models any time: the conversation carries over.`,
      '',
      `SyncBot needs no account. Your chats are private. They're used only to answer you and to improve SyncBot. Your messages are sent to one of the free AI providers in the model menu (Groq, Cloudflare or OpenRouter) to be answered, so please do not share anything private.`,
    ].join('\n');
  }
  const scope = `My whole world is ${firstName}'s profile: his roles, projects, technologies, education, certifications and contact details.`;
  return `I am SyncBot — ${modelLabel} running inside this browser tab, on your own GPU. ${scope} Your questions are answered right here, without an AI service. Your chats are private. They're used only to answer you and to improve SyncBot.`;
}

/* ----------------------------------------------------------------- entry */

/** Where the answering model runs — changes what SyncBot may claim about privacy. */
export type ModelLocation = 'cloud' | 'device';

export interface FastAnswerInput {
  profile: Profile;
  dossier: Dossier;
  question: string;
  /** Recent turns, to tell whether "he" still means him. */
  history?: ChatTurn[];
  /** Short human name for the loaded model, e.g. "a 0.5B language model". */
  modelLabel: string;
  where: ModelLocation;
}

/**
 * Returns a finished answer when the question is one of the looked-up kinds or
 * is plainly off-topic, and `null` when the model should handle it.
 */
export function fastAnswer({
  profile,
  dossier,
  question,
  history = [],
  modelLabel,
  where,
}: FastAnswerInput): string | null {
  const asked = question.trim();
  if (!asked) return null;

  if (SELF.test(asked)) return selfAnswer(profile.info.first_name, modelLabel, where);

  // On the device the whole conversation is about him; in the cloud it has to be established.
  const aboutHim = where === 'device' || aboutSubject({ profile, dossier, question: asked, history });

  if (aboutHim && CONTACT.test(asked) && !namesSomethingSpecific(asked, profile)) {
    return contactAnswer(profile);
  }

  if (aboutHim && QUANTITY.test(asked) && CAREER.test(asked) && !namesSomethingSpecific(asked, profile)) {
    return experienceAnswer(profile);
  }

  // Only the on-device model is limited to his profile; the cloud answers anything.
  if (where === 'device' && !isOnTopic(dossier.chunks, asked)) {
    return offTopicReply(profile.info.first_name);
  }

  return null;
}
