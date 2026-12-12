# farhanzaman.dev — version 1.10

A new site on the same foundations as 1.07: one particle field behind every
page that builds the FZ mark and then flies into a new shape for each part of
the story, three complete looks (dark, classic, retro), SyncBot as the site's
own agent, and an admin with visitor insights.

```
version_1.10/
├── data/             portfolio.json (all content) + gaming_videos.json, served at /data
├── frontend/         React + TypeScript + Vite; three.js, GSAP, Lenis
├── syncbot-worker/   Cloudflare Worker: SyncBot's answers (Groq) and its knowledge of the profile
├── backend/          PHP: visitor tracking, contact messages, gaming refresh
├── admin/            PHP: Overview, Conversations, Content editor for portfolio.json, Messages
└── build/            build.bat -> release_<timestamp>/
```

## Content: `data/portfolio.json`

Everything the site and SyncBot say comes from this one file (profile version
2). Edit it in **admin → Content**, or by hand. The shape is typed in
`frontend/src/site/data/types.ts`.

- `site.base_url` is the only place the site's address is written; the tracking
  and contact APIs are derived from it.
- After changing the profile, redeploy SyncBot (`npm run deploy` in
  `syncbot-worker/`): the worker bundles the file at deploy time.
- `data/backups/` holds a copy of the file from before every admin save.

## Frontend

```
cd frontend
npm install
npm run dev      # http://localhost:3050 (serves ../data at /data)
npm run build    # -> dist/
```

| Route | Page |
| --- | --- |
| `/` | The story in nine scenes: arrival, thesis and numbers, what I do and how I work, career, selected work, the loop, beyond code, ask my AI, contact |
| `/work`, `/work/:slug` | All projects with filters; a case study per project |
| `/about` | Story, principles, career, education, certifications, toolbox |
| `/hobbies` | Art gallery and the gaming channel (`/art`, `/gaming`, `/hobbies` from 1.07 redirect here) |
| `/syncbot` | SyncBot full screen |

`.env.local` (not committed):

```
VITE_SYNCBOT_URL=https://syncbot.fz-arnob.workers.dev
# Optional, dev only: send tracking and the contact form to a local backend.
# VITE_API_HOST=http://127.0.0.1:8091/backend/api
```

### How it is put together (`frontend/src/site/`)

| Folder | What |
| --- | --- |
| `stage/` | `shapes.ts` (point clouds: logo, seed, network, path, stack, frame, ring, helix, sphere, grid, wave, orb, launch), `Stage.ts` (the WebGL particles, morphs and looks), `director.ts` (lazy loading and `useScene`, which binds a section to a shape) |
| `motion/` | Lenis smooth scroll and the `data-*` reveal vocabulary (`data-split`, `data-reveal`, `data-count`, `data-scrub`) |
| `theme.ts` | The three looks; `<html data-theme>`, fonts loaded on demand, page re-mounted in place on a switch |
| `agent/` | SyncBot: launcher, panel, full screen with chat history, model picker, web search, voice |
| `pages/` | Home, Work, case study, About, Hobbies, SyncBot, 404 |
| `track.ts` | The tracking vocabulary (see below) |
| `styles/` | `base`, `sections`, `pages`, `agent`, and `themes.css` (classic and retro) |

Reduced motion is respected everywhere: no smooth scroll, no morphs, text
shown at once. The 3D stage is a separate chunk loaded after the first paint;
without WebGL the site reads normally without it.

## SyncBot (`syncbot-worker/`)

- Free models only, on three allowances, each metered in its own unit from the
  usage the provider reports with every answer:
  - Groq: GPT OSS 120B, Qwen 3.8 27B, GPT OSS 20B (200K tokens a day each).
  - Cloudflare Workers AI: GLM 4.7 Flash, Gemma 4 26B, thinking off
    (10,000 neurons a day shared, about 12 an answer).
  - OpenRouter: Gemma 4 31B, Nemotron 3.5 Lightning (50 free requests a day shared).
- Auto (the default) sends each question to the model whose allowance has the most
  room left, weighted a little for quality, so every allowance is used up by
  midnight UTC. Visitors can pick a model; the conversation carries over, and if
  the pick is resting the next one answers and the reply says which.
- Prompts are kept short: a compact system prompt, about 2,800 characters of
  profile records, the last six turns with old answers trimmed, and a reply cap
  by question difficulty.
- Fair use (`wrangler.jsonc`), reset at midnight UTC:
  - Every question needs a visitor pass (`src/session.ts`). The page gets one
    from `/session` with a solved Cloudflare Turnstile check and two
    fingerprints of the device (`frontend/src/lib/syncbot/device.ts`); the pass
    is signed, lasts 6 hours and only works from the network it was issued to.
  - 20 answers a day per person: the highest count of their device, their
    browser and their machine on this network, so clearing storage, a private
    window or a second browser on the same machine does not start a new day.
  - 60 a day per network (an office, a home), so minting new devices cannot
    add up; 5 web searches a day per person; 8 questions a minute per device;
    120 answers an hour for the whole site.
  - The page never sends a question on its own: "Ask SyncBot" buttons open
    the chat with questions to pick from.
- Knowledge: `src/portfolio.ts` turns `portfolio.json` into the identity block
  and one retrievable record per project, role and topic.
- Web search: Tavily, then Brave, then Wikipedia + DuckDuckGo.
- Secrets: `wrangler secret put GROQ_API_KEY`, `OPENROUTER_API_KEY` and
  `TURNSTILE_SECRET` (and `TAVILY_API_KEY`, `BRAVE_API_KEY`). Workers AI needs no
  key. The Turnstile site key (public) goes in `frontend/.env.production` as
  `VITE_TURNSTILE_SITEKEY`. Without `TURNSTILE_SECRET` the browser check is off;
  `/health` reports `"turnstile": false` when it is.

```
cd syncbot-worker
npm install
npm run deploy   # after any change to the worker or to data/portfolio.json
npm run tail     # live logs
```

## Tracking and the admin

The site queues every event in the browser (`frontend/src/lib/collect.ts`) and
sends them in batches to `backend/api/collect.php`: when 30 are waiting, when
the oldest has waited 30 seconds, and with `navigator.sendBeacon` when the tab
is hidden or closed. The queue is mirrored to localStorage, so a crashed tab's
events go with the next visit; failed sends are retried with backoff; every
event has an id made in the browser, so a batch sent twice is stored once.
SyncBot's finished questions and answers travel in the same batches, into
`syncbot_chats` and `syncbot_messages`. Each event is one row in
`visitor_tracking`:

| Tag | Values |
| --- | --- |
| page | HOME, WORK, CASE_STUDY, ABOUT, HOBBIES, SYNCBOT, NOT_FOUND |
| feature | SECTION, NAV, CTA, PROJECT, PROJECT_LINK, AGENT, CONTACT_FORM, SOCIAL, RESUME, ART_ITEM, GAMING_VIDEO, SCROLL_DEPTH, SESSION, FILTER, THEME |
| activity | PAGE_VIEW, VIEW, CLICK, SUBMIT, ASK, SCROLL, LEAVE |
| action | the detail: section id, project slug, question, model, scroll %, time bucket |

Each event also carries the visit (session) it belongs to, the page's path, a
number (seconds on screen, percent scrolled) and a little JSON (the page view's
id; on a visit's first page, the referrer and any `utm_` tags). Each batch
carries `visitor_id` (kept in localStorage, used when the old cookie is absent).

**admin/** (`/admin/`, one password):

- **Overview**: visitors, sessions, engaged sessions, engaged time and
  visitors who reached out, against the previous period; visitors and page
  views per day (per hour for today); the steps from arriving to reaching
  out; goals; channels (direct, LinkedIn, search, GitHub, social, sites,
  campaigns); pages and case studies (views, time, read to the end, exits);
  how far down the home page people read; when they come; SyncBot (topics,
  most asked, models, how answers ended); new and returning visitors,
  devices, countries, browsers, screens; recent sessions as paths, each
  opening into every step of the visit.
- **Conversations**: every SyncBot chat in full, searchable, filtered by web
  search, errors or returning visitors, linked to the visit it happened in.

The Overview never reads the raw events. `admin/lib/Rollup.php` summarises
them into `stats_daily`, `stats_visitor_days` and `stats_sessions`. Every visit
to the admin brings them up to date: it looks for raw rows newer than the last
one summarised (and for new messages) and summarises again only the days they
belong to, late arrivals included. The work runs in small steps planned from
row counts (a busy day is split by visitor), each far inside a host's 30 second
limit. An ordinary visit finishes in a few seconds and shows the latest data; a
large backlog (the first run after the migration) is built by the page's
script, one step after another with a progress bar, and the data appears when
it is done. Days are cut at midnight in `ANALYTICS_UTC_OFFSET`
(`backend/config/configApp.php`, `+06:00`), not by the host's clock; changing
it rebuilds the summaries. Bots are left out of the numbers.

Local test data: `php backend/sql/testdata/generate.php` writes three years of
made-up visits, conversations and messages (about 1.3 million events) to
`backend/sql/testdata/portfolio_testdata.sql`; `php import.php` in the same
folder loads it into the local `if0_34434817_portfolio` database (it replaces
that database: never point it at production). Neither is part of a release.
- **Content**: every section of `portfolio.json`; list sections edit item by
  item (add, duplicate, reorder, delete) with JSON checked as you type and
  again on the server (slugs, groups, dates) before anything is written.
- **Messages**: the contact form inbox, with reply and archive.

## Build

`build\build.bat` produces `build\release_<timestamp>\` with the site, `data\`,
`backend\` and `admin\`, and `DEPLOY.txt`. Run `backend/sql/ddl/schema.sql`
once on a new database.
