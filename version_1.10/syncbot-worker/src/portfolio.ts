/**
 * What SyncBot knows about Farhan, built from data/portfolio.json (profile v2).
 *
 * Two products:
 *   - a Dossier: the identity block sent with every question, plus one
 *     retrievable chunk per project, role, school and topic, ranked by
 *     knowledge.ts's retrieve() against each question;
 *   - a legacy Profile view, because facts.ts (contact card, experience totals)
 *     and router.ts still speak the old shape. Only what they read is filled in.
 */

import type { KnowledgeChunk, Dossier } from '../../frontend/src/lib/syncbot/knowledge';
import { formatMonths, tenures, totalExperienceMonths } from '../../frontend/src/lib/syncbot/knowledge';
import type { Experience, Profile } from '../../frontend/src/types/profile';
import {
  flatStack,
  formatPeriod,
  numberShown,
  type Portfolio,
  type Project,
} from '../../frontend/src/site/data/types';

function chunk(id: string, topic: string, text: string, priority: number, aliases = ''): KnowledgeChunk {
  return { id, topic, text, haystack: `${topic} ${text} ${aliases}`.toLowerCase(), priority };
}

const lines = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('\n');

/** "2022-10" → "2022-10-01"; "2024" → "2024-01-01". */
function isoDate(value: string | null, end = false): string | null {
  if (!value) return null;
  const [year, month] = value.split('-');
  return `${year}-${month ?? (end ? '12' : '01')}-01`;
}

/* ----------------------------------------------------------- legacy view */

/** Software roles only: teaching and own work are told in prose, not counted. */
const COUNTED = /full-time/i;

export function legacyProfile(data: Portfolio): Profile {
  const { person, positioning, site, contact } = data;
  const experiences: Experience[] = data.career
    .filter((role) => COUNTED.test(role.type) && role.org !== 'Independent')
    .map((role, index) => ({
      experience_id: String(index + 1),
      institute_name: role.org,
      institute_std: null,
      institute_url: role.url ?? '',
      start_date: isoDate(role.period.start)!,
      end_date: isoDate(role.period.end, true),
      is_present: role.period.end ? '0' : '1',
      position: role.title,
      project_details: role.line,
      project_text_1: null,
      project_text_2: null,
      project_text_3: null,
      project_url_1: null,
      project_url_2: null,
      project_url_3: null,
    }));

  return {
    info: {
      profile_id: site.profile_id,
      full_name: person.display_name,
      first_name: person.first_name,
      last_name: person.display_name.split(' ').slice(-1)[0],
      nick_name: person.nickname,
      designations: positioning.roles,
      intro_text: positioning.intro,
      about_text: positioning.about.join(' '),
      intro_image_url: person.photo,
      resume_url: person.resume,
      expertise_preference_details: '',
      website_base_url: site.base_url,
      website_domain_name: site.domain,
      contact_preference_details: contact.line,
      address: person.location,
      phone: contact.phone,
      secondary_phone: '',
      email: contact.email,
      alternative_email: '',
      facebook_url: person.links.facebook ?? '',
      github_url: person.links.github ?? '',
      linkedin_url: person.links.linkedin ?? '',
      whatsapp_url: contact.whatsapp,
    },
    educations: [],
    experiences,
    // Names only: router.ts and facts.ts use them to spot questions about him.
    expertises: data.toolbox.map((tool, index) => ({
      expertise_id: String(index),
      name: tool.name,
      description: '',
      duration: '',
      level: '',
    })),
    skills: [],
    achievements: [],
    projects: data.projects.map((project, index) => ({
      project_id: String(index),
      name: project.name,
      work_role: project.role,
      logo_image: '',
      type: project.kind,
      stack: '',
      details: project.summary,
      live_text: null,
      live_url: project.links.live ?? null,
      scope_of_work: project.tagline,
      source_url: project.links.source ?? null,
      start_date: isoDate(project.period.start) ?? '',
      current_status: project.status,
      methodology: project.method ?? '',
      last_contribution_date: isoDate(project.period.end) ?? '',
      tech_stack: flatStack(project.stack).join(','),
      challenges: (project.engineering?.map((item) => item.title) ?? project.challenges ?? []).join(','),
      future_scope: null,
      media: [],
    })),
    gallery: [],
  };
}

/* ---------------------------------------------------------------- dossier */

function projectText(data: Portfolio, project: Project): string {
  const group = data.meta.groups[project.group]?.title ?? project.group;
  const stack = Array.isArray(project.stack)
    ? project.stack.join(', ')
    : Object.entries(project.stack)
        .map(([layer, tools]) => `${layer}: ${tools.join(', ')}`)
        .join('; ');
  const where = project.client
    ? `Built for ${project.client.name}${project.client.via ? ` through ${project.client.via}` : ''}.`
    : '';
  const visibility =
    project.visibility === 'private'
      ? 'Private project: the source is not public.'
      : project.visibility === 'client'
        ? 'Client work under confidentiality: no source or internal details beyond what is written here.'
        : '';
  return lines(
    `${project.name}${project.name_local ? ` (${project.name_local})` : ''}: ${project.tagline}`,
    `Group: ${group}. Kind: ${project.kind}. Status: ${project.status}. Period: ${formatPeriod(project.period)}. His role: ${project.role}.${project.team ? ` Team: ${project.team}.` : ''}`,
    where,
    visibility,
    project.summary,
    project.story &&
      `Problem: ${project.story.problem}\nWho it is for: ${project.story.people}\nHis approach: ${project.story.approach}`,
    project.features?.length ? `What it does: ${project.features.join('; ')}.` : '',
    project.contributions?.length
      ? `What he built himself: ${project.contributions.map((item) => `${item.title} (${item.detail})`).join('; ')}.`
      : '',
    project.loop &&
      `How it checks its own work: plan: ${project.loop.plan}; make: ${project.loop.make}; look: ${project.loop.look}; fix: ${project.loop.fix}.`,
    project.ai && `AI in it: ${project.ai.does} Models: ${project.ai.models.join(', ')}.`,
    project.architecture?.length
      ? `Architecture: ${project.architecture.map((item) => `${item.part}: ${item.detail}`).join('; ')}.`
      : '',
    `Stack: ${stack}.`,
    project.engineering?.length
      ? `Engineering problems he solved: ${project.engineering
          .map((item) => `${item.title}: ${item.problem} Solution: ${item.fix}${item.result ? ` Result: ${item.result}` : ''}`)
          .join(' | ')}`
      : project.challenges?.length
        ? `Hard parts: ${project.challenges.join(', ')}.`
        : '',
    project.results?.length
      ? `Results: ${project.results.map((item) => `${item.value} ${item.label}`).join('; ')}.`
      : '',
    Object.entries(project.links)
      .filter(([, url]) => !!url)
      .map(([kind, url]) => `${kind}: ${url}`)
      .join(' · ')
  );
}

export function portfolioDossier(data: Portfolio): Dossier {
  const { person, positioning, contact } = data;
  const legacy = legacyProfile(data);
  const roles = tenures(legacy.experiences);
  const total = formatMonths(totalExperienceMonths(legacy.experiences));
  const current = data.career.find((role) => role.period.end === null && role.type !== 'Own work');
  const featured = data.projects.filter((project) => project.featured).map((project) => project.name);

  const core = lines(
    `SUBJECT: ${person.full_name} (goes by ${person.first_name}, nickname "${person.nickname}"). Based in ${person.location}.`,
    `ROLES: ${positioning.roles.join(' / ')}.`,
    current ? `CURRENTLY: ${current.title} at ${current.org}, since ${formatPeriod(current.period).split(' – ')[0]}. ${current.line}` : '',
    `PROFESSIONAL SOFTWARE EXPERIENCE: ${total}, since September 2021. Use this figure exactly as written. Before that he taught maths and physics part-time (Forecast, 2018 to 2021).`,
    `WHO HE IS: ${positioning.intro}`,
    `HOW HE WORKS: he starts with the problem's story and the people in it, works out what they need, then designs and builds the whole solution end to end (${data.approach.steps.map((step) => step.title).join(' → ')}).`,
    `HEADLINE: ${positioning.headline}`,
    `FEATURED WORK: ${featured.join(', ')}.`,
    `AVAILABILITY: ${positioning.availability.line}`,
    `CONTACT: ${contact.email} · ${contact.phone} · ${person.links.linkedin ?? ''}`
  );

  const chunks: KnowledgeChunk[] = [];

  chunks.push(
    chunk(
      'about',
      'ABOUT / IN HIS OWN WORDS',
      lines(...positioning.about, `Thesis: ${positioning.thesis}`),
      82,
      'about bio background story who is he life school college university hobbies interests'
    ),
    chunk(
      'approach',
      'HOW HE WORKS / APPROACH AND PRINCIPLES',
      lines(
        `${data.approach.title}: ${data.approach.line}`,
        ...data.approach.steps.map((step, index) => `${index + 1}. ${step.title}: ${step.text}`),
        'Principles:',
        ...positioning.principles.map((item) => `- ${item.title}: ${item.text}`)
      ),
      94,
      'approach process method how does he work design architecture solution end to end problem user needs principles values style'
    ),
    chunk(
      'focus',
      'WHAT HE DOES / FOCUS AREAS',
      lines(
        ...data.focus.map((item) => `${item.title}: ${item.line} (${item.points.join(', ')})`),
        `How he builds, layer by layer: ${data.build_layers.map((layer) => `${layer.title} (${layer.tools.join(', ')})`).join('; ')}.`
      ),
      92,
      'skills expertise services what does he do specialise strengths ai engineering solution architecture model fine-tuning'
    ),
    chunk(
      'living-tools',
      'LIVING TOOLS',
      lines(
        data.loop.what ?? `${data.loop.title}: ${data.loop.line}`,
        `${data.loop.title}: ${data.loop.steps.map((step) => `${step.title}: ${step.text}`).join(' ')}`,
        `Living tools he has built: ${(data.loop.tools ?? data.projects.filter((project) => project.group === 'living-tools').map((project) => project.slug))
          .map((slug) => data.projects.find((project) => project.slug === slug)?.name)
          .filter(Boolean)
          .join(', ')}.`
      ),
      88,
      'living tool tools what is ai thinking automate background self check verify fix agent loop plan make look fix'
    ),
    chunk(
      'numbers',
      'NUMBERS',
      data.numbers
        .map((item) => {
          // Growing numbers (lines of code) are worked out for today, as on the site.
          const shown = numberShown(item);
          const exact = shown.total ? `, about ${shown.total.toLocaleString('en')} exactly` : '';
          return `${shown.value}${item.suffix} ${item.label}${exact} (${item.basis}).`;
        })
        .join('\n'),
      70,
      'how many numbers stats count'
    )
  );

  chunks.push(
    chunk(
      'career',
      'CAREER / ALL ROLES',
      lines(
        `Total professional software experience: ${total} (${roles.map((role) => `${role.employer} ${role.duration}`).join(', ')}). Never add technology durations together.`,
        ...data.career.map(
          (role) =>
            `- ${role.title} at ${role.org} (${role.type}), ${formatPeriod(role.period)}. ${role.line} ${role.points.join(' ')}`
        )
      ),
      84,
      'career experience job work employer company bjit doodle forecast role position history years current job'
    )
  );

  data.projects.forEach((project) => {
    const top = project.featured ? 93 : project.group === 'archive' ? 55 : 78;
    chunks.push(
      chunk(
        `project-${project.slug}`,
        `PROJECT / ${project.name}: ${project.tagline}`,
        projectText(data, project),
        top,
        `${project.slug.replace(/-/g, ' ')} project ${project.kind} ${project.group.replace(/-/g, ' ')}`
      )
    );
  });

  chunks.push(
    chunk(
      'projects-index',
      'ALL PROJECTS / INDEX',
      Object.entries(data.meta.groups)
        .map(([id, group]) => {
          const names = data.projects.filter((project) => project.group === id).map((project) => `${project.name} (${project.tagline})`);
          return `${group.title}: ${names.join('; ')}`;
        })
        .join('\n'),
      85,
      'projects list portfolio work built made apps products all'
    ),
    chunk(
      'education',
      'EDUCATION AND RESEARCH',
      lines(
        ...data.education.map((item) => `- ${item.degree}${item.field && !item.degree.includes(item.field) ? ` (${item.field})` : ''}, ${item.school}, ${formatPeriod(item.period)}.${item.note ? ` ${item.note}.` : ''}`),
        ...data.research.map((item) => `Research: "${item.title}", ${item.kind}, ${item.where}, ${item.year}, supervised by ${item.supervisor}. ${item.line}`)
      ),
      80,
      'education study degree university college school mba bsc thesis research brac dhaka college'
    ),
    chunk(
      'toolbox',
      'TOOLBOX / TECHNOLOGIES',
      Object.entries(
        data.toolbox.reduce<Record<string, string[]>>((groups, tool) => {
          (groups[tool.group] ??= []).push(tool.since ? `${tool.name} (since ${tool.since})` : tool.name);
          return groups;
        }, {})
      )
        .map(([group, tools]) => `${group}: ${tools.join(', ')}`)
        .join('\n'),
      78,
      'technologies technology tools tooling stack tech languages language frameworks framework libraries java python react spring claude database databases db sql nosql postgres postgresql mysql oracle sqlite firebase cloud clouds platform platforms hosting aws gcp azure devops docker testing know knows used use worked'
    ),
    chunk(
      'certifications',
      'CERTIFICATIONS, ACTIVITIES AND PROBLEM SOLVING',
      lines(
        ...data.certifications.map((item) => `- ${item.name}, ${item.issuer}, ${item.date}${item.url ? ` (${item.url})` : ''}`),
        data.problem_solving.line,
        data.problem_solving.profiles.map((item) => `${item.site}: ${item.url}`).join(' · '),
        ...data.activities.map((item) => `- ${item.year}: ${item.text}`)
      ),
      60,
      'certificate certification ielts hackerrank leetcode codeforces competitive programming activities volunteering club scholarship'
    ),
    chunk(
      'beyond',
      'BEYOND CODE / ART AND GAMING',
      lines(
        data.art.line,
        `Artworks: ${data.art.items.map((item) => `${item.title} (${item.medium})`).join(', ')}.`,
        `${data.gaming.line} Channel: ${data.gaming.channel} (${data.gaming.url}), ${data.gaming.stats.videos} videos, ${data.gaming.stats.views.toLocaleString('en')} views as of ${data.gaming.stats.as_of}.`
      ),
      50,
      'hobby hobbies art painting drawing photography gaming valorant youtube channel run fz run'
    ),
    chunk(
      'contact',
      'CONTACT',
      lines(
        `Email ${contact.email}. Phone ${contact.phone}. WhatsApp ${contact.whatsapp}. Located in ${person.location}.`,
        Object.entries(person.links)
          .map(([site, url]) => `${site}: ${url}`)
          .join(' · '),
        `${contact.headline} ${contact.line} References: ${contact.references}`
      ),
      72,
      'contact reach email phone hire available resume cv linkedin github whatsapp connect'
    )
  );

  return { core, chunks, recordCount: data.projects.length + data.career.length + data.education.length + data.toolbox.length };
}
