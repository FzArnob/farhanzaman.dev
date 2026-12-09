/**
 * Shape of data/portfolio.json (version 2 of the profile). The site reads it
 * at runtime and the SyncBot worker bundles it at deploy time, so this file is
 * kept free of browser APIs.
 */

export interface Period {
  /** "YYYY-MM" or "YYYY". */
  start: string;
  /** null while it is still going. */
  end: string | null;
}

export interface Link {
  live?: string | null;
  source?: string | null;
  download?: string | null;
  video?: string | null;
}

export interface Story {
  problem: string;
  people: string;
  approach: string;
}

export type GroupId = 'living-tools' | 'models-agents' | 'products' | 'client-work' | 'archive';

export interface Project {
  slug: string;
  name: string;
  name_local?: string;
  group: GroupId;
  featured?: boolean;
  order?: number;
  year?: number;
  tagline: string;
  kind: string;
  status: string;
  visibility: 'public' | 'private' | 'client';
  client?: { name: string; via: string | null; url: string | null } | null;
  period: Period;
  role: string;
  team?: string;
  summary: string;
  story?: Story;
  features?: string[];
  contributions?: { title: string; detail: string }[];
  /** Older, shorter form: the hard parts by name only. `engineering` replaces it. */
  challenges?: string[];
  /** The hard technical problems in building it: the problem, how it was solved, and what came of it. */
  engineering?: { title: string; problem: string; fix: string; result?: string }[];
  loop?: { plan: string; make: string; look: string; fix: string };
  ai?: { models: string[]; does: string };
  architecture?: { part: string; detail: string }[];
  stack: Record<string, string[]> | string[];
  method?: string;
  results?: { value: string; label: string }[];
  links: Link;
  /**
   * cover: the logo image; video: a Vimeo/YouTube link or a video file;
   * images: screenshots, in order; the first leads the Overview, the rest
   * fill Screens. Each is a path, or { src, caption }.
   */
  media: { cover?: string | null; video?: string | null; images?: (string | { src: string; caption?: string })[] };
}

export interface CareerEntry {
  org: string;
  url: string | null;
  title: string;
  type: string;
  period: Period;
  line: string;
  points: string[];
  projects: string[];
}

export interface EducationEntry {
  school: string;
  url: string;
  degree: string;
  field: string;
  period: Period;
  note: string | null;
}

export interface Step {
  id: string;
  title: string;
  text: string;
}

export interface Portfolio {
  site: { profile_id: string; base_url: string; domain: string };
  meta: { version: number; updated: string; groups: Record<GroupId, { title: string; line: string }> };
  person: {
    full_name: string;
    display_name: string;
    first_name: string;
    nickname: string;
    location: string;
    timezone: string;
    photo: string;
    resume: string;
    website: string;
    links: Record<string, string>;
  };
  positioning: {
    headline: string;
    roles: string[];
    /** Two lines for the hero; the full intro is on About. */
    short_intro?: string;
    intro: string;
    thesis: string;
    thesis_highlights: string[];
    about: string[];
    principles: { title: string; text: string }[];
    availability: { open: boolean; looking_for: string[]; line: string };
  };
  numbers: { value: number; suffix: string; label: string; basis: string; growth?: Growth }[];
  focus: { id: string; title: string; line: string; points: string[] }[];
  build_layers: { id: string; title: string; line: string; tools: string[] }[];
  approach: { title: string; line: string; steps: Step[] };
  loop: {
    title: string;
    line: string;
    /** Said word by word as the ring section scrolls in, before the ring closes. */
    intro?: string;
    steps: Step[];
    /** What a living tool is, in full (SyncBot's answer to "what is a living tool?"). */
    what?: string;
    /** Projects that are living tools, whatever group they are listed under. */
    tools?: string[];
  };
  /** The agents' names on the threads behind Selected work, in thread order. Symbolic. */
  work_agents?: string[];
  projects: Project[];
  career: CareerEntry[];
  education: EducationEntry[];
  research: {
    title: string;
    kind: string;
    where: string;
    year: number;
    supervisor: string;
    line: string;
    links: { paper: string | null; source: string | null };
  }[];
  certifications: { name: string; issuer: string; date: string; url: string | null }[];
  problem_solving: { line: string; profiles: { site: string; url: string }[]; source: string };
  activities: { year: number; text: string }[];
  /** `since` is the year first used; left out where it isn't known. Group "Coding agents" is shown apart. */
  toolbox: { name: string; group: string; since?: number; used_in: string[] }[];
  art: { line: string; items: { title: string; medium: string; image: string; thumb: string }[] };
  gaming: {
    channel: string;
    handle: string;
    url: string;
    line: string;
    videos_file: string;
    stats: { videos: number; views: number; as_of: string };
  };
  ideas: { title: string; line: string; status: string; uses: string[] }[];
  testimonials: { quote: string; name: string; role: string; relation: string }[];
  contact: {
    headline: string;
    line: string;
    email: string;
    phone: string;
    whatsapp: string;
    references: string;
  };
  syncbot: {
    suggestions: string[];
    /** Seconds SyncBot rests between its idle animations on its button (default 5; 0 turns them off). */
    idle_gap_seconds?: number;
    /** The same, for the SyncBot at the top of an empty chat (default 3). */
    chat_idle_gap_seconds?: number;
  };
  /** The resume's own wording; everything factual comes from the sections above (site/resume/resume.ts). */
  resume?: ResumeConfig;
}

/**
 * The words that are the resume's alone. Text may use **bold**, [text](url)
 * and the placeholders {years}, {projects}, {gaming_channel}, {gaming_url}
 * and {gaming_views}, filled in from the live data when the PDF is made.
 */
export interface ResumeConfig {
  file_name?: string;
  /** Under the name; the roles joined with " | " when left out. */
  title?: string;
  summary?: string;
  skills?: { label: string; items: string }[];
  /** Per job, matched on `org`: a different title or type (null hides it), a line under it, and the bullets. */
  experience?: { org: string; title?: string; type?: string | null; line?: string; text?: string; points?: string[] }[];
  /** The projects listed, in order: which link to print, and the resume's own text and tech line. */
  projects?: { slug: string; link?: 'live' | 'source' | 'download' | null; text?: string; tech?: string }[];
  /** The closing line under the projects. */
  projects_more?: string;
  /** Per degree, matched on `degree`: a grade, and whether to print only the final year. */
  education?: { degree: string; grade?: string; end_year_only?: boolean }[];
  research_line?: string;
  /** The activities list; the competitive-programming line is made from problem_solving and goes first. */
  activities?: string[];
}

/* ----------------------------------------------------------------- dates */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(value: string | null): string {
  if (!value) return 'now';
  const [year, month] = value.split('-');
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}

export function formatPeriod(period: Period | undefined): string {
  if (!period) return '';
  if (period.end && period.end === period.start) return formatMonth(period.start);
  return `${formatMonth(period.start)} – ${formatMonth(period.end)}`;
}

/** Roles newest first (by start), so the oldest comes last. */
export function newestFirst<T extends { period: Period }>(roles: T[]): T[] {
  return [...roles].sort((a, b) => b.period.start.localeCompare(a.period.start));
}

/** Still going: no end date. */
export function isCurrent(period: Period | undefined): boolean {
  return !!period && !period.end;
}

export function yearOf(project: Project): string {
  if (project.year) return String(project.year);
  return project.period.start.slice(0, 4);
}

/** A grouped stack as one flat list, in order. */
export function flatStack(stack: Project['stack']): string[] {
  return Array.isArray(stack) ? stack : Object.values(stack).flat();
}

/**
 * A number that keeps growing on its own, e.g. lines of code. From `since`
 * (midnight, local time at `utc_offset`) it adds `per_workday` on every working
 * day (`workdays`: 0 = Sunday), spread across the day so it creeps up rather
 * than jumping at midnight. The daily amount rises by `yearly_step` each
 * January after the start year. Shown divided by `unit`, to `decimals` places.
 */
export interface Growth {
  since: string;
  base: number;
  per_workday: number;
  yearly_step: number;
  workdays: number[];
  utc_offset: number;
  unit: number;
  decimals: number;
}

const DAY = 86_400_000;

/** The running total at `now`, as a whole number. */
export function grownTotal(growth: Growth, now = Date.now()): number {
  const shift = growth.utc_offset * 3_600_000;
  // Both in "local time as if it were UTC", so getUTC* reads local calendar days.
  const start = Date.parse(`${growth.since}T00:00:00Z`);
  const here = now + shift;
  let total = growth.base;
  if (!Number.isFinite(start) || here <= start) return total;
  const firstYear = new Date(start).getUTCFullYear();
  for (let day = start; day < here; day += DAY) {
    const date = new Date(day);
    if (!growth.workdays.includes(date.getUTCDay())) continue;
    const rate = growth.per_workday + growth.yearly_step * (date.getUTCFullYear() - firstYear);
    total += rate * Math.min(1, (here - day) / DAY);
  }
  return Math.floor(total);
}

/** What a number shows: its value (grown, if it grows) and how many decimals. */
export function numberShown(item: Portfolio['numbers'][number], now = Date.now()): { value: number; decimals: number; total?: number } {
  if (!item.growth) return { value: item.value, decimals: 0 };
  const total = grownTotal(item.growth, now);
  const factor = 10 ** item.growth.decimals;
  // Rounded down, so the headline never claims more than the running total.
  return { value: Math.floor((total / item.growth.unit) * factor) / factor, decimals: item.growth.decimals, total };
}
