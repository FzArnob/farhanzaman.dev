/**
 * Decides, without a model call, what each question needs:
 *
 *  - `web`     — fresh facts (news, prices, scores, "latest", recent years), or
 *                the visitor pressed the web toggle. Costs one search.
 *  - `profile` — it is about the site's owner, so his records go in the prompt.
 *  - `effort`  — how hard the model should think. Maths gets a real budget and
 *                the code-execution tool; small talk gets almost none, which is
 *                what keeps simple answers instant.
 *
 * Regexes rather than a classifier call on purpose: a second request per
 * question would halve the free daily allowance, and a wrong guess is cheap —
 * the visitor can always force the web on with the toggle.
 */

import { aboutSubject, namesProfileEntity } from '../../frontend/src/lib/syncbot/facts';
import type { Dossier } from '../../frontend/src/lib/syncbot/knowledge';
import type { ChatTurn } from '../../frontend/src/lib/syncbot/prompt';
import type { Profile } from '../../frontend/src/types/profile';

export type Effort = 'minimal' | 'low' | 'medium' | 'high';

export interface Intent {
  web: boolean;
  /** True when the visitor asked for the web explicitly (toggle). */
  forcedWeb: boolean;
  /** Time-sensitive wording — search news rather than the general web. */
  fresh: boolean;
  profile: boolean;
  math: boolean;
  code: boolean;
  effort: Effort;
}

/** Things that change after a model's training data was collected. */
const FRESH =
  /\b(latest|newest|recent(ly)?|currently|today'?s?|tonight|yesterday|tomorrow|this (week|weekend|month|year|season)|last (week|month|night)|right now|nowadays|as of now|news|headlines?|breaking|announce(d|ment|ments)?|released?|launch(ed|es)?|upcoming|trending|viral|prices?|cost of|stock|shares?|market cap|exchange rate|crypto|bitcoin|ethereum|weather|forecast|scores?|fixtures?|standings|who won|winners?|election|polls?|ceo of|president of|prime minister of|live (score|updates?))\b/i;
/** A recent or future year is a strong freshness signal on its own. */
const YEAR = /\b20(2[5-9]|[3-9]\d)\b/;
const ASKS_FOR_SEARCH =
  /\b(search( the)?( web| online| google)?|google it|look (it )?up|browse|on the (web|internet)|with sources|cite|citations?)\b/i;

const MATH =
  /(\d\s*[-+*/^×÷=<>%]\s*[\d(a-z]|\b(solve|equation|inequality|integral|integrate|derivative|differentiate|limit|matrix|matrices|determinant|eigen\w*|probability|permutations?|combinations?|factorial|primes?|gcd|lcm|logarithm|log|sin|cos|tan|sqrt|square root|cube root|percent(age)?|calculate|compute|evaluate|simplify|factori[sz]e|prove|proof|theorem|sum of|series|sequence|average|mean|median|variance|standard deviation|statistics?|geometry|algebra|calculus|interest rate|compound)\b|[∫∑√π∞≤≥≠])/i;
const CODE =
  /(```|\b(code|coding|function|method|class|bug|debug|error|exception|stack ?trace|regex|sql|query|algorithm|complexity|big-?o|api|javascript|typescript|python|java|kotlin|swift|c\+\+|c#|rust|golang|php|react|vue|angular|node(\.?js)?|css|html|compile|refactor|implement|leetcode)\b)/i;
const REASONING =
  /\b(why|explain|compare|comparison|difference between|pros and cons|trade-?offs?|analy[sz]e|step by step|plan|design|architecture|strategy|riddle|puzzle|logic|reason)\b/i;
const SMALL_TALK =
  /^\s*(hi|hello|hey|yo|thanks|thank you|thx|ok(ay)?|cool|nice|great|good (morning|afternoon|evening|night)|bye|goodbye|how are you)\b[\s!.?]*$/i;

export function classify(input: {
  profile: Profile;
  dossier: Dossier;
  question: string;
  history: ChatTurn[];
  forceWeb: boolean;
}): Intent {
  const { profile, dossier, question, history, forceWeb } = input;

  const isProfile =
    aboutSubject({ profile, dossier, question, history }) || namesProfileEntity(profile, question);
  const math = MATH.test(question);
  const code = CODE.test(question);

  // Questions about the owner are answered from his records, not the web — his
  // "latest project" is in the profile, not in the news — unless the visitor
  // explicitly asks for a search.
  const fresh = FRESH.test(question) || YEAR.test(question);
  const web = forceWeb || (!isProfile && (fresh || ASKS_FOR_SEARCH.test(question)));

  let effort: Effort = 'low';
  if (SMALL_TALK.test(question)) effort = 'minimal';
  else if (math) effort = 'high';
  else if (code || REASONING.test(question) || question.length > 280) effort = 'medium';

  return { web, forcedWeb: forceWeb, fresh, profile: isProfile, math, code, effort };
}
