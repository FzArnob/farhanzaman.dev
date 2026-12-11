# LinkedIn Projects section

Fourteen projects, all added to LinkedIn on 10 Dec 2026, in this order: client projects first, then personal projects. Each entry follows LinkedIn's **Add project** form. All facts come from the portfolio (`version_1.10/data/portfolio.json`). Client projects name the client and the project only; internal business logic, workflows and credentials stay out.

How to read each entry:

- **Project name:** what goes in the name field.
- **Dates:** start and end month. "Ongoing" means tick *I am currently working on this project*.
- **Associated with:** the position to link it to: a BJIT or Doodle Inc. role, Freelance, or Personal.
- **Skills:** every skill from the project's stack that LinkedIn has. Not available on LinkedIn, so left out: Playwright, Vite, GitHub Actions, JPA.
- **Media:** LinkedIn could only build a link preview for pocketalk.com; fzarnob.com, GitHub and tribel.com links fail, so the other projects have no media.
- **Description:** as on LinkedIn. The stack is in the skills, not the description.

Project pages on fzarnob.com show the new client names only after the site is built and deployed.

---

## Client projects

### 1. IR Meeting Assistant

- **Project name:** IR Meeting Assistant
- **Dates:** Jun 2026 – Jul 2026
- **Associated with:** Senior Software Engineer at BJIT
- **Skills:** Python (Programming Language) · FastAPI · SQLAlchemy · PostgreSQL · Azure Speech · Anthropic Claude · Vertex AI · Azure OpenAI · Docker · Nginx · Large Language Models (LLM) · Speech Recognition
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/ir-meeting-assistant

**Description:**

> Client: CEC (Computer Engineering & Consulting), Japan, via BJIT
>
> One of two investor-relations GenAI platforms delivered in parallel for CEC, a Tokyo Stock Exchange Prime-listed system integrator. IR staff upload meeting audio and documents; the system transcribes the meeting, splits it into questions and answers, sorts each investor question into categories and writes the minutes, on a multi-provider LLM layer that switches between Claude, Vertex AI and Azure OpenAI.
>
> My part (full-stack developer, Python / FastAPI): moved the app from a single SQLite file to a 3-tier Docker deployment on PostgreSQL, built the IR meeting module end to end, and added roles and permissions, session checks and a background job queue that recovers after a restart. Delivered to UAT.
>
> Team: 3 developers on this platform, in a 7-engineer team (5 offshore, 2 onsite QA/bridge in Japan).

### 2. CyberBridge System (CBS)

- **Project name:** CyberBridge System (CBS)
- **Dates:** Jul 2025 – May 2026
- **Associated with:** Senior Software Engineer at BJIT
- **Skills:** Java · Spring Boot · Spring Security · Oracle Database · React.js · TypeScript · Ant Design · Legacy Modernization · REST APIs
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/data-integration-platform

**Description:**

> Client: Shin-Etsu Chemical, Japan, via BJIT
>
> Shin-Etsu Chemical's CyberBridge System moves order, batch and shipping data between offices, plants and partners. It was migrated from a PowerBuilder desktop app of about 270k lines and 100+ windows to Spring Boot and React, keeping the old business rules and messages.
>
> My part (lead backend developer): top backend contributor, with about 60% of the final backend (161 commits, ~40k lines): ~100 REST endpoints across 37 controllers, a shared permission framework, and 546 of the 1,000+ unit tests.
>
> Team: 18 engineers (15 offshore, 3 onsite QA/bridge in Japan).

### 3. Patent Management System (PAT)

- **Project name:** Patent Management System (PAT)
- **Dates:** Aug 2026 – Ongoing
- **Associated with:** Senior Software Engineer at BJIT
- **Skills:** Java · Spring Boot · Oracle Database · React.js · TypeScript · Ant Design · Legacy Modernization
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/patent-cost-system

**Description:**

> Client: Shin-Etsu Chemical, Japan, via BJIT
>
> Shin-Etsu Chemical's patent management system is moving from a legacy PowerBuilder desktop app (about 280k lines) to a Java and React web platform. Working with connected systems, it covers patent applications, filing deadlines, R&D disclosures and licensing, and it must behave exactly like the old app.
>
> My part (full-stack developer): closing every gap found in QA with the legacy app as the reference, and proving each fix with measurements. 3,980 of 3,980 chart-axis cases identical, 0 sort differences over 6,084 real values, 92 tickets resolved in about 10 weeks and 330+ backend unit tests added. Top backend contributor by commits.
>
> Team: 14 engineers (10 offshore, 4 onsite QA/bridge in Japan).

### 4. Pocketalk Ventana

- **Project name:** Pocketalk Ventana
- **Dates:** Oct 2022 – Dec 2025
- **Associated with:** Software Engineer at BJIT
- **Skills:** Java · Spring Boot · Spring Security · Google Cloud Platform (GCP) · Google Cloud SQL · Google BigQuery · Cloud Firestore · Pub/Sub · Amazon Web Services (AWS) · Amazon S3 · Amazon SES · Amazon SQS · Kubernetes · REST APIs
- **Media:** https://www.pocketalk.com/ (added)

**Description:**

> Client: Sourcenext, Japan, via BJIT
>
> Pocketalk Ventana is the console companies use to manage their Pocketalk translators: see how the devices are used, organise them into groups, change their settings remotely and pull reports.
>
> My part (core backend engineer, Oct 2022 – Dec 2025): dashboards, groups, remote settings, reports and role-based access changed at runtime.

### 5. Tribel

- **Project name:** Tribel
- **Dates:** Sep 2021 – Feb 2022
- **Associated with:** Full Stack Engineer at Doodle Inc.
- **Skills:** React.js · Redux.js · GraphQL · Node.js · AWS Lambda · AWS AppSync · Amazon Dynamodb · Amazon Cognito · Amazon S3
- **Media:** none on LinkedIn (no preview available). Links for reference: https://www.tribel.com/

**Description:**

> Client: Omar Rivero (Tribel), via Doodle Inc.
>
> Tribel is a social network that ranks posts by how good they are rather than who posted them.
>
> My part (full stack engineer): over six months I built its feeds, search, profiles, groups and connections, and helped move the backend to serverless on AWS Lambda, AppSync, DynamoDB, Cognito and S3.

---

## Personal projects

3D Explainer Studio, Golpo Studio and AI Ink Studio are associated with **Freelance**; the rest are associated with **Personal**. Both need matching Experience entries on LinkedIn first, so these nine are saved with *Associated with* empty for now.

### 6. SyncBot

- **Project name:** SyncBot
- **Dates:** Sep 2025 – Ongoing
- **Associated with:** Personal
- **Skills:** Cloudflare Workers · Google Gemini · Groq · OpenRouter · WebLLM · React.js · TypeScript · Large Language Models (LLM) · AI Agents
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/syncbot and https://github.com/FzArnob/farhanzaman.dev

**Description:**

> The AI assistant on my portfolio. It answers anything, and anything about me from my profile. A Cloudflare Worker sends each question to the fastest free model with quota left (Google, Groq, OpenRouter or Cloudflare Workers AI), searches the live web when a question needs fresh facts, and keeps a ledger of every limit. If every cloud model is busy, a small model runs in the visitor's browser instead.
>
> Results: first words in 1.4 s, live web answers with sources in about 5 s, and $0 a month to run on free tiers.

### 7. 3D Explainer Studio

- **Project name:** 3D Explainer Studio
- **Dates:** Nov 2026 – Ongoing
- **Associated with:** Freelance
- **Skills:** Anthropic Claude · Claude Code · Three.js · Blender · Voice Cloning · Python (Programming Language) · Ffmpeg · Text-to-Speech · AI Agents
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/3d-explainer-studio

**Description:**

> Give it a topic and it hands back a finished 3D explainer video, Shorts or long form. Claude researches the topic, writes the narration and plans every shot. Claude Code sessions then write each shot as a Three.js scene, render a contact sheet, look at it and fix it until it's right. I get back the video, a thumbnail and the upload text.

### 8. Golpo Studio

- **Project name:** Golpo Studio
- **Dates:** Nov 2026 – Ongoing
- **Associated with:** Freelance
- **Skills:** Claude Code · PyTorch · Python (Programming Language) · JavaScript · Ffmpeg · Text-to-Speech · Voice Cloning · Generative AI
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/golpo-studio

**Description:**

> Animated Bangla story videos with a lesson, from a three-line idea. I tell the story roughly; Claude writes a local screenplay and directs every scene. The studio speaks it in natural Bangla voices, including my own cloned voice, animates it in a hand-made look, adds music and sound, and hands me the video, a thumbnail and the upload text.
>
> Results: about 10 minutes from a 3-line idea to a finished 3-minute 1080p video, rendered at 23 fps on an RTX 5060 Ti.

### 9. AI Ink Studio

- **Project name:** AI Ink Studio
- **Dates:** Oct 2026 – Ongoing
- **Associated with:** Freelance
- **Skills:** Anthropic Claude · Python (Programming Language) · FastAPI · PyTorch · Electron.js · Ffmpeg · Generative AI
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/ai-ink-studio

**Description:**

> Drawing-timelapse reels that get planned, made and posted on their own, for my channel Sketch By FZ. It turns an idea, a sketch or a photo into a vertical reel of a hand drawing the character, pencil first, then pen and brush, with the beat drop landing on the switch from sketch to ink. Claude plans the month and times each post, and the app uploads and schedules it on YouTube, TikTok, Instagram and Facebook.
>
> Results: a 20-second 1080p reel in 106 seconds, with 0 GB of GPU memory used while idle.

### 10. Adit

- **Project name:** Adit
- **Dates:** Jul 2025 – Ongoing
- **Associated with:** Personal
- **Skills:** PyTorch · ONNX · OpenCV · Optical Character Recognition (OCR) · Ffmpeg · Electron.js · Node.js · SQLite · Computer Vision · Python (Programming Language)
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.com/work/adit

**Description:**

> Finds every kill in hours of Valorant gameplay and cuts them to the beat. Adit reads long recordings, finds every kill in the kill feed, works out who killed whom, cuts out my own kills without re-encoding, and builds a montage with one kill on every beat of the music I pick. It makes the clips for my gaming channel, Run Fz Run.
>
> Results: 99.91% accuracy for its trained portrait scanner on 4,320 held-out windows, and no kill drifts more than 8 ms off its beat at 60 fps.

### 11. CuteTube

- **Project name:** CuteTube
- **Dates:** Oct 2026 – Ongoing
- **Associated with:** Personal
- **Skills:** Python (Programming Language) · React.js · Ffmpeg · PyInstaller
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.github.io/cutetube/ and https://github.com/FzArnob/cutetube/releases/latest

**Description:**

> A Windows app for browsing YouTube, Instagram, Facebook and TikTok without ads, and keeping what you want. It opens the real sites with ads and trackers blocked. A side panel changes with the page you're on, so saving a video, a playlist, a whole channel or someone's photos is one click. No accounts and no tracking.

### 12. CuteMute

- **Project name:** CuteMute
- **Dates:** Aug 2026 – Ongoing
- **Associated with:** Personal
- **Skills:** Python (Programming Language) · Tkinter · PyInstaller
- **Media:** none on LinkedIn (no preview available). Links for reference: https://fzarnob.github.io/cute-mute/ and https://github.com/FzArnob/cute-mute/releases/latest

**Description:**

> One key to mute your microphone. While it's muted, a small badge sits in the corner on top of everything, so you're never muted or live by accident. It's a single 10 MB file built with nothing but Python's standard library and direct Windows calls.
>
> Results: about 3 ms from keypress to muted, 0 ms of CPU over 15 seconds idle, and about 25 MB of memory.

### 13. Tally

- **Project name:** Tally
- **Dates:** Sep 2025 – Ongoing
- **Associated with:** Personal
- **Skills:** React.js · TypeScript · Flutter · Dart · PHP · MySQL
- **Media:** none on LinkedIn (no preview available). Links for reference: https://github.com/FzArnob/tally

**Description:**

> Books for small shops and makers: what's in stock, what each customer owes, what things cost to make, and how the business is doing. It started as a PHP web app, got a Flutter mobile version, and is now a React app with Google sign-in for several users and several books. In development.

### 14. C Academy TMS

- **Project name:** C Academy TMS
- **Dates:** Oct 2023 – Oct 2023
- **Associated with:** Personal
- **Skills:** Spring Boot · Spring Security · JSON Web Token (JWT) · Hibernate · React.js · Redux.js · Selenium
- **Media:** none on LinkedIn (no preview available). Links for reference: https://github.com/FzArnob/Training-Management-System

**Description:**

> A training management system that runs a corporate training programme from application to evaluation, for a sample company called C Academy. Open source.
