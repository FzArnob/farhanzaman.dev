/*
 * The resume, made in the browser from the live portfolio data and saved as
 * a PDF. Nothing on a server: pdfmake lays it out and writes the file.
 *
 * Built for applicant tracking systems: one column in reading order, real
 * text in the standard PDF fonts (nothing embedded, nothing drawn as a
 * picture, every word selectable), standard section names, dates on every
 * entry, and links written out in full. Only colour changes with the look
 * the visitor has on; the page stays white.
 *
 * The words that are the resume's alone live in portfolio.json's `resume`
 * section; the facts (contact details, jobs and dates, project names and
 * years, education, certificates, research, profiles) come from the rest.
 */
import type { Theme } from '../theme';
import type { Portfolio, Project, ResumeConfig } from '../data/types';

/* ---------------------------------------------------------------- looks */

interface Look {
  /** Body and heading fonts: the PDF's standard families. */
  body: 'Times' | 'Helvetica';
  head: 'Times' | 'Helvetica' | 'Courier';
  size: number;
  name: string;
  heading: string;
  link: string;
  rule: string;
  band: string;
  muted: string;
}

/* Each look's colours, darkened where needed so they print on white. */
const LOOKS: Record<Theme, Look> = {
  dark: {
    body: 'Helvetica',
    head: 'Helvetica',
    size: 9.2,
    name: '#0b0f16',
    heading: '#0b7a6c',
    link: '#0b7a6c',
    rule: '#cde6e1',
    band: '#eef8f6',
    muted: '#5b6470',
  },
  classic: {
    body: 'Times',
    head: 'Times',
    size: 10.1,
    name: '#1b1916',
    heading: '#9b2335',
    link: '#0f6b63',
    rule: '#ddd5c6',
    band: '#f7f3ea',
    muted: '#5e574c',
  },
  retro: {
    body: 'Helvetica',
    head: 'Courier',
    size: 9.2,
    name: '#1a1c2c',
    heading: '#8a5a00',
    link: '#0e7490',
    rule: '#cfd3e6',
    band: '#fbf4e2',
    muted: '#555b75',
  },
  // The new looks: the page stays white and the fonts standard (ATS); colour
  // follows the look, darkened where needed to print well.
  blueprint: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#0b2f6e', heading: '#0d3b8a', link: '#0d3b8a', rule: '#c3d5f1', band: '#edf3fc', muted: '#4b5f80' },
  neon: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#14062f', heading: '#a3129b', link: '#0b7f8c', rule: '#e6c8ef', band: '#fbeffd', muted: '#5d4b70' },
  pcb: { body: 'Helvetica', head: 'Courier', size: 9.2, name: '#0b3d24', heading: '#0b5e36', link: '#9a6a1c', rule: '#c5dfcf', band: '#edf6f0', muted: '#4b6253' },
  bauhaus: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#111111', heading: '#c81e16', link: '#1f4bd1', rule: '#e3dccb', band: '#fdf3cf', muted: '#555048' },
  aurora: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#14161f', heading: '#5a3ae0', link: '#00876f', rule: '#ddd6fb', band: '#f2eeff', muted: '#5f6578' },
  anime: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#0e0b08', heading: '#d92b21', link: '#a15c00', rule: '#f2d98a', band: '#fff6d6', muted: '#5c5145' },
  brutal: { body: 'Helvetica', head: 'Helvetica', size: 9.2, name: '#000000', heading: '#000000', link: '#000000', rule: '#000000', band: '#f2ffb0', muted: '#333333' },
};

/* ------------------------------------------------------------- the text */

/*
 * The standard fonts write WinAnsi (Windows-1252): anything outside it would
 * come out as a wrong glyph, so it is spelled in plain characters instead.
 */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const REPLACE: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '≥': '>=',
  '≤': '<=',
  '≈': '~',
  '✓': '',
  '✔': '',
  '‑': '-',
  '‐': '-',
  '−': '-',
  ' ': ' ',
  ' ': ' ',
};
function plain(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(ch)) out += ch;
    else if (ch in REPLACE) out += REPLACE[ch];
    else if (ch === '\n') out += ' ';
    else {
      const bare = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
      out += /^[\x20-\x7e]+$/.test(bare) ? bare : '';
    }
  }
  return out;
}

/** "https://www.linkedin.com/in/x/" -> "linkedin.com/in/x" */
function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function monthYear(value: string | null): string {
  if (!value) return 'Present';
  const [year, month] = value.split('-');
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}
const yearOf = (value: string | null | undefined) => (value ? value.slice(0, 4) : '');

type Inline = string | Record<string, unknown>;

/*
 * A line of resume text to pdfmake runs: **bold** and [text](url). Words
 * with a hyphen and links are kept whole (noWrap): a hyphen split across
 * lines reads to an ATS as a missing one.
 */
function runs(source: string, look: Look, base: Record<string, unknown> = {}): Inline[] {
  const text = plain(source);
  const out: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  const pushPlain = (chunk: string, style: Record<string, unknown>) => {
    // Hyphenated words as unbreakable runs; the rest as ordinary text.
    const parts = chunk.split(/(\S*\w-\w\S*)/);
    parts.forEach((part, i) => {
      if (!part) return;
      out.push(i % 2 ? { text: part, noWrap: true, ...style } : { text: part, ...style });
    });
  };
  for (const match of text.matchAll(pattern)) {
    if (match.index! > last) pushPlain(text.slice(last, match.index), base);
    if (match[1] !== undefined) pushPlain(match[1], { ...base, bold: true });
    else out.push({ text: match[2], link: match[3], color: look.link, noWrap: match[2].length < 40, ...base });
    last = match.index! + match[0].length;
  }
  if (last < text.length) pushPlain(text.slice(last), base);
  return out;
}

/* -------------------------------------------------------------- the data */

/** The placeholders resume text may use, from the live data. */
function fill(text: string, data: Portfolio): string {
  const fullTime = data.career.filter((job) => /full/i.test(job.type)).map((job) => job.period.start).sort();
  const first = fullTime[0] ?? data.career.map((job) => job.period.start).sort()[0];
  const years = first ? Math.floor((Date.now() - new Date(`${first.length === 4 ? `${first}-01` : first}-01`).getTime()) / 3.156e10) : 0;
  const views = data.gaming?.stats?.views ?? 0;
  const roundedViews = views >= 1e6 ? `${Math.floor(views / 1e5) / 10}M` : views >= 1e3 ? `${Math.floor(views / 1e5) * 100 || Math.floor(views / 1e3)}k` : String(views);
  return text
    .replace(/\{years\}/g, String(years))
    .replace(/\{projects\}/g, String(data.projects.length))
    .replace(/\{gaming_channel\}/g, data.gaming?.channel ?? '')
    .replace(/\{gaming_url\}/g, data.gaming?.url ?? '')
    .replace(/\{gaming_views\}/g, roundedViews);
}

function techOf(project: Project): string {
  return Object.values(project.stack ?? {})
    .flat()
    .slice(0, 10)
    .join(', ');
}

/* ---------------------------------------------------------- the document */

/** Where each piece of a section starts: its id ("Section title:index") to its page. */
type Placement = Map<string, number>;

/**
 * `splits`: pieces that begin a page while the piece before them, in the
 * same section, is on the page before. The box is closed above each of
 * these and opened again on the new page, so no box is left open at a
 * page's foot or head. Found by laying the document out (see downloadResume).
 */
function buildDocument(data: Portfolio, look: Look, splits: Set<string> = new Set()) {
  const config: ResumeConfig = data.resume ?? {};
  const t = (text: string) => fill(text, data);
  const person = data.person;
  const website = person.website || data.site.base_url;

  /*
   * Page breaks fall only between whole pieces. A section is a box whose
   * rows never split across pages (dontBreakRows); each row is one piece
   * that belongs together: the heading with the first entry, a job's title
   * line with its summary and first bullet, a whole project, a bullet. So a
   * page can end between two bullets or two projects, never inside one, and
   * a heading is never left alone at the foot of a page.
   */
  interface Piece {
    nodes: unknown[];
    /** Space above it, in points, when it is not the first in its section. */
    gap: number;
  }
  const piece = (nodes: unknown[], gap = 0): Piece => ({ nodes, gap });

  const band = (title: string) => ({
    table: {
      widths: ['*'],
      body: [[{ text: title.toUpperCase(), style: 'h2', fillColor: look.band, margin: [6, 4, 6, 3] }]],
    },
    layout: {
      hLineWidth: (i: number) => (i === 1 ? 0.8 : 0),
      vLineWidth: () => 0,
      hLineColor: () => look.rule,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
  });

  const box = (title: string, pieces: Piece[], from: number, withHeading: boolean) => {
    const last = pieces.length - 1;
    const body = pieces.map((part, i) => {
      const inner = { id: `${title}:${from + i}`, stack: part.nodes, margin: [7, i === 0 ? 5 : part.gap, 7, i === last ? 6 : 0] };
      return [i === 0 && withHeading ? { stack: [band(title), inner] } : inner];
    });
    return {
      table: { widths: ['*'], dontBreakRows: true, body },
      layout: {
        // The box: its sides, its top and its bottom, and the line under the
        // heading (drawn by the band); nothing between the pieces.
        hLineWidth: (i: number, node: { table: { body: unknown[] } }) => (i === 0 || i === node.table.body.length ? 0.8 : 0),
        vLineWidth: () => 0.8,
        hLineColor: () => look.rule,
        vLineColor: () => look.rule,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [0, 0, 0, 7],
    };
  };

  /* A section: one box, or several where it runs on to the next page. */
  const section = (title: string, pieces: Piece[]) => {
    const boxes: unknown[] = [];
    let start = 0;
    pieces.forEach((_, i) => {
      if (i > start && splits.has(`${title}:${i}`)) {
        boxes.push(box(title, pieces.slice(start, i), start, start === 0));
        start = i;
      }
    });
    boxes.push(box(title, pieces.slice(start), start, start === 0));
    return { stack: boxes };
  };

  /* A line with something on the left and its date on the right. */
  const row = (left: Inline[], when: string) => ({
    columns: [
      { text: left, width: '*' },
      { text: plain(when), width: 'auto', alignment: 'right', noWrap: true, margin: [8, 0, 0, 0] },
    ],
    columnGap: 0,
  });

  /* One bullet, as its own list so each can be a piece of its own. */
  const bullet = (item: string, first: boolean) => ({
    ul: [{ text: runs(t(item), look) }],
    margin: [2, first ? 2 : 1.4, 0, 0],
    markerColor: look.heading,
  });

  /* ------------------------------------------------------------- header */
  const contactOne: Inline[] = [];
  const joinTo = (target: Inline[], parts: Inline[][]) =>
    parts.forEach((part, i) => {
      if (i) target.push({ text: '  |  ', color: look.muted });
      target.push(...part);
    });
  joinTo(contactOne, [
    [plain(person.location)],
    [{ text: plain(data.contact.phone), link: `tel:${data.contact.phone.replace(/[^\d+]/g, '')}`, color: look.link, noWrap: true }],
    [{ text: plain(data.contact.email), link: `mailto:${data.contact.email}`, color: look.link, noWrap: true }],
  ]);
  const contactTwo: Inline[] = [];
  const profile = (label: string, url: string | undefined): Inline[] =>
    url ? [`${label}: `, { text: shortUrl(url), link: url, color: look.link, noWrap: true }] : [];
  joinTo(
    contactTwo,
    [profile('Portfolio', website), profile('GitHub', person.links.github), profile('LinkedIn', person.links.linkedin)].filter(
      (part) => part.length
    )
  );

  const header = [
    { text: plain(person.full_name).toUpperCase(), style: 'name' },
    { text: plain(t(config.title ?? data.positioning.roles.join(' | '))), style: 'title' },
    { text: contactOne, margin: [0, 0, 0, 1.5] },
    { text: contactTwo, margin: [0, 0, 0, 9] },
  ];

  /* ------------------------------------------------------------ sections */
  const content: unknown[] = [...header];

  if (config.summary) content.push(section('Summary', [piece([{ text: runs(t(config.summary), look) }])]));

  if (config.skills?.length) {
    // Short enough to keep whole.
    content.push(
      section('Skills', [
        piece(
          config.skills.map((group) => ({
            text: [{ text: `${plain(group.label)}: `, bold: true }, ...runs(t(group.items), look)],
            margin: [0, 0, 0, 1.6],
          }))
        ),
      ])
    );
  }

  // Experience: every job in the data, newest first, with the resume's own
  // words where given. The title line, its line under it and the first
  // bullet are one piece; each further bullet is a piece of its own.
  const experience: Piece[] = [];
  data.career.forEach((job, index) => {
    const own = config.experience?.find((entry) => entry.org === job.org);
    const title = own?.title ?? job.title;
    const type = own && 'type' in own ? own.type : job.type;
    const typeText = type && /time|contract|intern|freelance/i.test(type) ? ` (${type})` : '';
    const orgRun: Inline = job.url
      ? { text: plain(job.org), link: job.url, bold: true, color: look.link }
      : { text: plain(job.org), bold: true };
    const head: unknown[] = [row([orgRun, `, ${plain(title)}${typeText}`], `${monthYear(job.period.start)} – ${monthYear(job.period.end)}`)];
    const line = own?.line ?? (own?.text || own?.points ? undefined : job.line);
    if (line) head.push({ text: runs(t(line), look, { italics: true }), margin: [0, 1, 0, 0] });
    if (own?.text) head.push({ text: runs(t(own.text), look), margin: [0, 1, 0, 0] });
    const points = own?.points ?? (own ? [] : job.points);
    if (points.length) head.push(bullet(points[0], true));
    experience.push(piece(head, index ? 6 : 0));
    points.slice(1).forEach((point) => experience.push(piece([bullet(point, false)])));
  });
  if (experience.length) content.push(section('Professional Experience', experience));

  // Projects: the resume's pick, with names, years and links from the
  // projects themselves. Each project is one piece.
  const picks = (config.projects ?? [])
    .map((pick) => ({ pick, project: data.projects.find((p) => p.slug === pick.slug) }))
    .filter((entry): entry is { pick: NonNullable<ResumeConfig['projects']>[number]; project: Project } => Boolean(entry.project));
  if (picks.length) {
    const pieces: Piece[] = picks.map(({ pick, project }, index) => {
      const links = project.links ?? {};
      const which = pick.link === undefined ? (links.live ? 'live' : links.source ? 'source' : null) : pick.link;
      const url = which ? (links as Record<string, string | null>)[which] : null;
      const left: Inline[] = [{ text: plain(project.name), bold: true }];
      if (url) left.push(', ', { text: shortUrl(url), link: url, color: look.link, noWrap: true });
      return piece(
        [
          row(left, yearOf(project.period?.start)),
          { text: runs(t(pick.text ?? project.tagline), look), margin: [0, 1, 0, 0] },
          {
            text: [{ text: 'Tech: ', bold: true, color: look.name }, plain(pick.tech ?? techOf(project))],
            color: look.muted,
            margin: [0, 1, 0, 0],
          },
        ],
        index ? 6 : 0
      );
    });
    // The closing line stays with the last project.
    if (config.projects_more) pieces[pieces.length - 1].nodes.push({ text: runs(t(config.projects_more), look), margin: [0, 6, 0, 0] });
    content.push(section('Selected Projects', pieces));
  }

  // Education, from the data; grades and year style from the resume's notes. Kept whole.
  if (data.education.length) {
    content.push(
      section('Education', [
        piece(
          data.education.map((entry, index) => {
            const own = config.education?.find((item) => item.degree === entry.degree);
            const name =
              entry.field && !entry.degree.toLowerCase().includes(entry.field.toLowerCase()) ? `${entry.degree}, ${entry.field}` : entry.degree;
            const start = yearOf(entry.period.start);
            const end = yearOf(entry.period.end) || 'Present';
            const when = own?.end_year_only || start === end ? end : `${start} – ${end}`;
            const left: Inline[] = [{ text: plain(name), bold: true }, `, ${plain(entry.school)}`];
            if (own?.grade) left.push(`; ${plain(own.grade)}`);
            return { ...row(left, when), margin: [0, index ? 2 : 0, 0, 0] };
          })
        ),
      ])
    );
  }

  // Certifications, newest first as listed. One piece.
  if (data.certifications.length) {
    const line: Inline[] = [];
    data.certifications.forEach((cert, i) => {
      if (i) line.push({ text: '  |  ', color: look.muted });
      line.push(cert.url ? { text: plain(cert.name), link: cert.url, color: look.link } : plain(cert.name));
      line.push(`, ${plain(cert.issuer)}, ${yearOf(cert.date)}`);
    });
    content.push(section('Certifications', [piece([{ text: line }])]));
  }

  // Research: each paper is a piece.
  if (data.research.length) {
    content.push(
      section(
        'Academic Research',
        data.research.map((paper, index) => {
          const source = paper.links.paper ?? paper.links.source;
          const parts: Inline[] = [
            { text: `"${plain(paper.title)}"`, bold: true },
            `, ${plain(paper.kind.toLowerCase())}, ${plain(paper.where)}, ${paper.year}`,
            paper.supervisor ? `; supervisor ${plain(paper.supervisor)}. ` : '. ',
            ...runs(t(index === 0 && config.research_line ? config.research_line : paper.line), look),
          ];
          if (source) parts.push(` ${paper.links.paper ? 'Paper' : 'Source'}: `, { text: shortUrl(source), link: source, color: look.link, noWrap: true });
          return piece([{ text: parts }], index ? 4 : 0);
        })
      )
    );
  }

  // Activities: competitive programming from the profiles, then the rest; a piece per bullet.
  const activities: string[] = [];
  const ps = data.problem_solving;
  if (ps?.profiles?.length) {
    const sites = ps.profiles.map((site) => `[${site.site}](${site.url})`);
    const list = sites.length > 1 ? `${sites.slice(0, -1).join(', ')} and ${sites[sites.length - 1]}` : sites[0];
    activities.push(`Competitive programming on ${list}${ps.source ? `; solutions at [${shortUrl(ps.source)}](${ps.source})` : ''}`);
  }
  activities.push(...(config.activities ?? data.activities.map((item) => `${item.text}, ${item.year}`)));
  if (activities.length) {
    content.push(section('Activities and Achievements', activities.map((item, i) => piece([bullet(item, i === 0)]))));
  }

  return {
    pageSize: 'A4',
    // 13mm sides, 11mm top, 10mm bottom (as the printed sample).
    pageMargins: [36.85, 31.2, 36.85, 28.35],
    info: {
      title: `${plain(person.full_name)} - Resume`,
      author: plain(person.full_name),
      subject: plain(t(config.title ?? data.positioning.roles.join(' | '))),
      keywords: plain((config.skills ?? []).map((group) => group.items).join(', ')),
      creator: website,
    },
    content,
    defaultStyle: { font: look.body, fontSize: look.size, lineHeight: 1.18, color: '#111111' },
    styles: {
      name: { font: look.head, fontSize: 24, bold: true, color: look.name, characterSpacing: 0.3, margin: [0, 0, 0, 3] },
      title: { font: look.head, fontSize: 11, bold: true, color: look.heading, margin: [0, 0, 0, 4] },
      h2: { font: look.head, fontSize: 12.5, bold: true, color: look.heading, characterSpacing: 0.4 },
    },
  };
}

/* ------------------------------------------------------------- download */

type PdfMake = {
  addFontContainer: (container: unknown) => void;
  createPdf: (doc: unknown) => { download: (name: string) => Promise<void>; getBuffer: () => Promise<unknown> };
};

let loaded: Promise<PdfMake> | null = null;
/** pdfmake and the three standard font families, fetched on the first click only. */
function loadPdfMake(): Promise<PdfMake> {
  loaded ??= (async () => {
    const [{ default: pdfMake }, times, helvetica, courier] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/standard-fonts/Times'),
      import('pdfmake/build/standard-fonts/Helvetica'),
      import('pdfmake/build/standard-fonts/Courier'),
    ]);
    const maker = pdfMake as PdfMake;
    for (const font of [times, helvetica, courier]) maker.addFontContainer((font as { default?: unknown }).default ?? font);
    return maker;
  })();
  loaded.catch(() => (loaded = null));
  return loaded;
}

/** Each piece's page, by laying the document out once. */
async function place(pdfMake: PdfMake, doc: Record<string, unknown>): Promise<Placement> {
  const placement: Placement = new Map();
  await pdfMake
    .createPdf({
      ...doc,
      pageBreakBefore: (node: { id?: string; startPosition?: { pageNumber: number } }) => {
        if (node.id && node.startPosition && !placement.has(node.id)) placement.set(node.id, node.startPosition.pageNumber);
        return false;
      },
    })
    .getBuffer();
  return placement;
}

/** The pieces that start a page while the piece before them, in the same section, does not. */
function breaksIn(placement: Placement): Set<string> {
  const splits = new Set<string>();
  for (const [id, page] of placement) {
    const cut = id.lastIndexOf(':');
    const index = Number(id.slice(cut + 1));
    if (!index) continue;
    const before = placement.get(`${id.slice(0, cut)}:${index - 1}`);
    if (before !== undefined && page > before) splits.add(id);
  }
  return splits;
}

/** Makes the resume from the data in the visitor's look and saves it. */
export async function downloadResume(data: Portfolio, theme: Theme): Promise<void> {
  const pdfMake = await loadPdfMake();
  const look = LOOKS[theme] ?? LOOKS.dark;
  const name = data.resume?.file_name ?? `${data.person.full_name.replace(/[^\w]+/g, '-')}-Resume.pdf`;
  // Lay it out, close and reopen the boxes where the pages break, and lay it
  // out again until the breaks stay put (closing a box can move what follows).
  let splits = new Set<string>();
  for (let pass = 0; pass < 4; pass += 1) {
    const found = breaksIn(await place(pdfMake, buildDocument(data, look, splits)));
    const next = new Set([...splits, ...found]);
    if (next.size === splits.size) break;
    splits = next;
  }
  await pdfMake.createPdf(buildDocument(data, look, splits)).download(name);
}
