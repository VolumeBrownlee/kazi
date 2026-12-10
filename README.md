# Kazi

<img src="icons/icon.svg" width="72" height="72" alt="Kazi app icon">

**Job search, under control.**

**Live:** [kazi-joshuaajuna05-6109s-projects.vercel.app](https://kazi-joshuaajuna05-6109s-projects.vercel.app) · **Source:** [github.com/VolumeBrownlee/kazi](https://github.com/VolumeBrownlee/kazi)

[![Checks](https://github.com/VolumeBrownlee/kazi/actions/workflows/ci.yml/badge.svg)](https://github.com/VolumeBrownlee/kazi/actions/workflows/ci.yml)

Kazi is a private, phone-first job application command centre. It captures opportunities from WhatsApp forwards, screenshots and links, then keeps deadlines, replies, interviews, offers and tailored CVs in one calm workspace.

No account. No trackers. Your records stay in the browser on your device. The server pieces are small and optional: an AI proxy that runs only when you enable AI and choose an AI action, a stateless link reader that runs only when you press **Read links**, and a token inbox that holds only the emails you forward through your own Gmail bridge.

---

## What it does

- **Capture from anywhere.** Paste a WhatsApp message or a batch of job links, attach a screenshot or PDF, and Kazi pulls out the role, company, deadline, location, source and contact details. **Read text from image** works on fliers and posters on the device, and **Read text from PDF** reads adverts with selectable text; neither file is uploaded. **Read links** fetches the public job pages in one pass, then you choose which jobs to add. Each job shows a local match reason from your CV and the advert keywords; duplicates already in the pipeline are flagged, not silently saved. On Android, Kazi can appear in the system share sheet.
- **Email capture without OAuth.** Optional. Create a private token, run a short open-source Apps Script in your own Gmail, and label only the job alerts you want. Kazi pulls those labelled messages when you tap **Check email**, then parses their text and links. No mailbox password, no full-inbox access and no background scanning.
- **Discover public roles.** Optional and manual. Check ReliefWeb, UNDP and Jobweb Uganda feeds, or add public company boards from Greenhouse, Lever, Ashby, Workable and SmartRecruiters. Watchlists stay on your device, East Africa and your skills rank first, duplicates and closed deadlines are dropped, and every role opens in the normal capture form for review. No scraping and no automatic applications.
- **One honest pipeline.** Every application moves through Captured → To apply → Applied → Interviewing → Offer, with a separate closed state for rejections. List and board views, source filters and search stay in sync. Archive a role and restore it from a drawer at the bottom of the pipeline.
- **Deadlines that speak up.** Today shows what is overdue, due now and waiting on you. The calendar collects deadlines, interviews and follow-ups, and exports to ICS for Google Calendar or your phone.
- **Replies, decoded.** Paste an email reply and Kazi classifies the intent (interview, rejection, offer, request for information, acknowledgement), extracts dates and suggests the next step. You log it in one tap.
- **A CV for each job.** Tailor a copy of your master CV against a job description. Keyword matching is transparent: you see exactly which terms matched, which are missing, and what changed. Edit the result in place, then print or download a clean copy.
- **Cover letters that start somewhere.** Generate a draft grounded in the job and your CV, then edit it with autosave.
- **Optional AI, clearly bounded.** Off by default. When you turn it on and press an AI action, Kazi can read a messy message, suggest a CV summary or draft a cover letter through a small server-side proxy. The local parser and generators keep working without it.
- **People and context.** Keep contacts, notes, timeline events and attachments with the application they belong to.
- **A guide that grows with the app.** A searchable in-app guide covers every screen, a start-here path on Today updates from your real records, and What's New points to each release. Contextual **?** links open the relevant topic from the screen you are on.
- **Portable by design.** JSON backup includes records and attachments. CSV export covers the pipeline. Restore a backup on another browser or device.
- **Works offline.** A service worker caches the shell; after the first load, the app opens without a connection.

---

## Run it locally

Kazi is a static site with no build step and no dependencies. It must be served over HTTP(S) — ES modules, the service worker and the share target do not work from `file://`.

```bash
cd kazi
npm run serve
# open http://localhost:4180
```

If you do not have npm:

```bash
cd kazi
python3 -m http.server 4180
```

Run the parser tests with:

```bash
npm test
```

---

## Publish it

Kazi is a static site plus optional serverless helpers: AI assistance, the link reader, public-role discovery and the token inbox. The core tracker works without any of them. The repository root is the Vercel project root.

```bash
npx vercel
npx vercel --prod
```

Or import the GitHub repository in Vercel and leave **Root Directory** at the repository root. No build command is needed.

To enable AI, add these environment variables in Vercel (Project → Settings → Environment Variables), then redeploy:

| Variable | Purpose |
| --- | --- |
| `AI_API_KEY` | Provider key. Kept server-side. |
| `AI_BASE_URL` | OpenAI-compatible base URL. Defaults to `https://api.openai.com/v1`. |
| `AI_MODEL` | Model name. Defaults to `gpt-4o-mini`. |

Any OpenAI-compatible provider works. For example, Gemini's free tier:

```text
AI_API_KEY=<your key>
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_MODEL=gemini-2.5-flash
```

Or OpenRouter:

```text
AI_API_KEY=<your key>
AI_BASE_URL=https://openrouter.ai/api/v1
AI_MODEL=meta-llama/llama-3.3-70b-instruct:free
```

`GEMINI_API_KEY`, `OPENROUTER_API_KEY` and `OPENAI_API_KEY` are also read directly if you prefer provider-specific names. Never put a key in `js/` or commit a `.env` file.

Without a key, the whole app still deploys and works; the AI toggle reports that AI is not configured. The proxy rate-limits requests per IP in memory, caps input size and never logs request bodies. For a busy public deployment, put a durable rate limit in front of it.

### Link reading

`api/enrich.js` reads public job pages. The browser sends only the URLs you chose, at most three at a time, and the page is parsed in memory. Nothing about the page is stored, and the endpoint does not send cookies, log in, or follow links found on the page.

- **What it returns:** role, company, location, work mode, salary, deadline, source and description when the page publishes them as JSON-LD `JobPosting` data or Open Graph/HTML. When a page has no structured data, Kazi falls back to the link slug and asks you to confirm the fields.
- **Limits:** 6 seconds per page, 1.5 MB read, three redirects, HTML only. The reader is rate-limited per IP (20/minute, 200/day) and caches successful reads for an hour.
- **Blocked by design:** private, loopback and link-local addresses; non-HTTP protocols; unusual ports; LinkedIn, Indeed, Facebook and other sites that forbid automated reading. When a site blocks the reader, Kazi keeps the link as a manual capture instead of failing the whole batch.
- **Match reasons:** after a card is read, Kazi compares the advert description with your master CV in the browser. It shows the keyword match percentage and the strongest matched terms. This happens locally; your CV is never sent to the link reader.
- **Privacy:** the function logs only the host, status, duration, extraction type and byte count. It never logs the URL path, page content or your records. The pages are not stored.
- **No keys:** link reading needs no API key or account. Deploying the function is enough.

If you only want the local app, the static site still works; **Read links** reports that the reader is unavailable and the manual capture form stays usable.

### Public-role discovery

`api/discover.js` checks only the fixed public sources the person selected: the ReliefWeb, UNDP and Jobweb Uganda RSS feeds, or public ATS boards on Greenhouse, Lever, Ashby, Workable and SmartRecruiters. The browser sends provider names and board slugs, never search text, CV data or local records.

- **Watchlists stay local.** They are part of the workspace state in `localStorage`. The server stores neither the watchlists nor the results.
- **Manual only.** Nothing is fetched until **Check public sources** is pressed. Results are cached in `sessionStorage` for six hours in that tab.
- **Bounded reads.** Each source has a timeout and a response-size cap. Ashby boards that return very large payloads fail cleanly with a "source too large" result instead of blocking the rest.
- **Normalised and capped.** The function extracts title, company, location, work mode, salary, deadline, posted date, description and public URL. It caps descriptions, boards and item counts.
- **Ranked locally.** East Africa, near deadlines, public postings, remote work and terms from the profile raise a role. Closed deadlines are hidden. Nothing is auto-saved: **Review & capture** opens the normal capture form.
- **Vetted sources.** A feed is added only when it is published as RSS or an API, `robots.txt` allows the path, and the site's terms do not prohibit reuse. Jobweb Uganda's job-only feed meets those tests. Boards whose terms require permission or forbid automated reading stay out.
- **No scraping.** BrighterMonday, Fuzu, LinkedIn and Indeed do not offer a public jobs API. Forward their alerts to the token inbox instead; `/api/discover` does not fetch those sites.

### Email capture

The optional token inbox lets you forward job-alert emails without giving Kazi access to your mailbox. A script you run in your own Google account watches one Gmail label and sends only those messages to `/api/inbox`. Kazi pulls them when you press **Check email** and opens the capture screen with their text and links; nothing is checked in the background.

1. Create a free [Upstash Redis](https://upstash.com) database through the Vercel Marketplace, or use another Redis-compatible REST endpoint.
2. Add `KAZI_INBOX_REST_URL` and `KAZI_INBOX_REST_TOKEN` to the Vercel project, then redeploy. The standard `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` and legacy `KV_REST_API_URL` / `KV_REST_API_TOKEN` names also work.
3. In Kazi, open **Settings → Email capture → Create private inbox** and copy the token.
4. Follow the [Gmail bridge setup](docs/email-bridge.html) or paste [`integrations/gmail-bridge.gs`](integrations/gmail-bridge.gs) into [script.google.com](https://script.google.com/home/projects/create).
5. Label the alerts you want with **Kazi** in Gmail, then tap **Check email** in Kazi.

What the server keeps:

- Only messages sent through your token: sender, subject, received time, plain text and links.
- The token itself is never stored; the Redis key is a SHA-256 hash. Each mailbox expires after 14 days and keeps the newest 20 messages.
- HTML is converted to text and stripped of scripts, styles, images and tracking pixels; attachments are ignored. Request bodies are capped at 96 KB and stored text at 12,000 characters.
- Logs contain the method, status, duration and item count — never the token, sender, subject or body.
- **Clear server inbox** deletes waiting messages immediately. Jobs already saved in Kazi are untouched.

The token is a password. Anyone who has it can add to or read that inbox. Use **Replace token** if it leaks, then update the Apps Script property. A JSON backup includes the token, so treat backups like passwords too. Without the Upstash variables the endpoint returns `503 inbox_not_configured` and the rest of Kazi keeps working.

## Install it on a phone

1. Open the deployed Vercel URL in Chrome on Android or Safari on iOS.
2. Use **Install app** / **Add to Home Screen**.
3. The app opens offline after the first visit.

Android Chrome also registers Kazi as a share target after installation, so a WhatsApp message, link or screenshot can be shared directly into the capture screen.

> The share target requires HTTPS in production. `localhost` is treated as secure for development. iOS does not support web share targets; use copy/paste there.

---

## A first run

The onboarding screen offers two paths:

- **Explore the sample workspace** loads Amina Nakato's eight-application demo, with CVs, a cover letter, contacts and dates. It is a complete story, not a blank form with a different name.
- **Start fresh** creates an empty workspace for you.

You can load the sample workspace later from **Settings → Sample workspace**, and remove it again without touching your own records.

### Learn the app

Open **Guide** in the sidebar (or **More → Guide**) for a searchable topic on every current feature, from capture to backups. Deep links such as `#/guide/pipeline` open a topic directly, and the **?** beside a screen's title jumps to its topic. The guide is the manual: it stays inside the app and works offline.

Today also carries a short **Start here** path. It is derived from your real records (not the sample workspace) and points at the next useful action, so it disappears naturally as you capture, schedule, tailor and back up. Hide it from Today and restore it later in the guide or Settings.

When a new version adds or changes a feature, the author updates the topic and bumps `GUIDE_VERSION` in `js/guide.js`. The next visit shows a one-time What's New card, and this is how the in-app manual stays current without a separate changelog. The sample workspace never affects checklist progress or What's New.

### Capture a job

Use the **+** button, the Capture shortcut, or share from another app. Kazi accepts:

- pasted text,
- links,
- screenshots and PDFs,
- a combination of the above.

The parser looks for role titles, companies, deadlines, locations, emails, phone numbers and common source names. Everything is editable before saving. For a screenshot, photo or forwarded flier, press **Read text from image**: Kazi reads it in a Web Worker on the device, fills the message box and runs the normal local parser. The first read downloads the vendored OCR runtime once (about 40 MB); after that it is cached for offline use. Images are never uploaded.

For a PDF advert, press **Read text from PDF**. Kazi extracts the selectable text on the device with the vendored PDF.js reader, fills the same message box and runs the same parser. The first PDF read downloads about 2 MB once; later reads are cached for offline use. Scanned PDFs have no text layer, so they are kept as evidence; read a screenshot of each page with **Read text from image** instead. PDF files are never uploaded.

When the message contains several links, Kazi lists them under the paste box. Press **Read links** to fetch the public pages, then review each card: use one in the form, retry a failed read, or remove it. Select the jobs you want and press **Add selected**. Jobs already in your pipeline are marked as duplicates. Attachments still apply to one job at a time; save that one with the form below.

With AI assistance enabled, **Read with AI** sends only the pasted message to the AI endpoint and fills the same fields. The local **Read this message** button always works and sends nothing.

### Track a reply

Open an application, choose **Log reply**, and paste the email body. Review the detected intent and dates, then save. The reply and suggested next step are added to the application timeline.

### Tailor a CV

Open a job, choose **Tailor CV**, and paste the job description. Kazi creates a copy of a chosen CV, compares the description with the CV content, and shows:

- matched keywords,
- missing keywords,
- suggested summary adjustments.

Nothing is invented silently. Review the tailored copy, edit it in the CV editor, then print it or download it.

With AI assistance enabled, **Suggest with AI** writes a profile summary from the selected CV facts and advert, and **Generate an AI draft** does the same for a cover letter. Both are drafts: check every claim. The local summary and cover generators are used automatically if AI is unavailable.

### Back up

**Settings → Download backup** produces a JSON file containing the workspace and all stored attachments. Keep it somewhere safe. CSV export is available for the pipeline; JSON is the complete restore format.

Restoring a backup replaces the current workspace after confirmation.

---

## Data, privacy and limits

- **Records:** `localStorage` key `kazi.state.v1`.
- **Attachments:** IndexedDB database `kazi-files`, object store `files`.
- **Android share hand-off:** IndexedDB database `kazi-shared`.
- **Offline shell:** Cache Storage, currently `kazi-shell-v22` for the app, `kazi-ocr-v1` for the OCR runtime and `kazi-pdf-v1` for the PDF reader. API responses are never cached. Each reader is cached separately after its first read, so it works offline without bloating the app-shell precache and survives app updates.
- No network requests are made after the shell loads unless you choose an action that needs one. **Read text from image** downloads the same-origin OCR runtime once, and **Read text from PDF** downloads the same-origin PDF reader once; both then run locally and send nothing; **Read links** sends the selected URLs to `/api/enrich`, which fetches the public pages and returns fields; **Read with AI**, **Suggest with AI** and **Generate an AI draft** send the selected text to `/api/ai`, which forwards it to the configured provider; **Check email** reads `/api/inbox`; **Check public sources** sends only the selected public feed names and board slugs to `/api/discover`. Nothing is sent in the background. There are no analytics, third-party fonts, CDNs or third-party browser scripts.
- AI is off by default. The capture screen always offers a local read, and local CV summaries and cover drafts remain available if the AI endpoint is missing or fails. Link reading and email capture are optional too: the manual form and the local parser work without either.

Because data is local:

- Clearing site data or uninstalling the browser profile deletes the workspace. Backups are the escape hatch.
- Data does not sync between devices or browsers automatically. Export and restore, or wait for the roadmap's sync work.
- Browser storage can be evicted under extreme storage pressure. Install the PWA and keep periodic backups.
- Backups are not encrypted. Treat the JSON file as sensitive.
- Notifications require browser permission and work best from an installed PWA. Kazi sends at most one reminder per day.
- Email is paste-first in this version. The optional Gmail bridge sends only messages you label; full Gmail/Outlook OAuth is deliberately out of scope.
- Emails waiting in the token inbox expire after 14 days. Anyone with the token can read that inbox, so treat it like a password.
- The share target is Android/Chromium only.
- Screenshots are read only when you press **Read text from image**, and PDFs only when you press **Read text from PDF**. A scanned PDF is stored as evidence, not transcribed.

---

## Project structure

```
kazi/
├── index.html              app shell, navigation, SVG sprite
├── styles.css              base design system, responsive and print styles
├── steady.css              active visual system and capture queue styles
├── manifest.webmanifest    PWA metadata, shortcuts, Android share target
├── sw.js                   offline shell, share-target POST, notifications
├── js/
│   ├── app.js              routing, views, forms, actions, editors
│   ├── store.js            state, persistence, demo data, analytics, export
│   ├── guide.js            feature registry, guide topics, checklist, releases
│   ├── discover.js         public-role sources, normalisation, ranking and cache
│   ├── cv.js               CV/cover rendering and keyword tailoring
│   ├── parse.js            job/reply/date parsing
│   ├── url.js              URL canonicalisation and duplicate keys
│   ├── enrich.js           link reading client, batch pool and merge rules
│   ├── inbox.js            token-inbox client, token generation and email text
│   ├── ai.js               opt-in AI client
│   ├── ocr.js              on-device image reader and line assembly
│   ├── pdf.js              on-device PDF text reader and line assembly
│   └── utils.js            dates, CSV, ICS, files, clipboard helpers
├── api/
│   ├── ai.js               server-side AI proxy (no key in the browser)
│   ├── enrich.js           stateless link reader (fetch, limits, cache)
│   ├── inbox.js            token inbox endpoint (GET/POST/DELETE)
│   ├── discover.js         public-role discovery endpoint (POST)
│   ├── _discover.js        fixed-source RSS and ATS adapters
│   ├── _inbox.js           token, email sanitising and retention rules
│   ├── _inbox-store.js     Upstash-compatible list store and rate limits
│   ├── _extract.js         JSON-LD/Open Graph/HTML extraction
│   └── _url-safety.js      target validation and SSRF protections
├── integrations/
│   └── gmail-bridge.gs     Apps Script bridge; sends only labelled Gmail
├── docs/
│   └── email-bridge.html   email bridge setup and privacy notes
├── tests/
│   ├── parse.test.mjs      parser tests
│   ├── enrich.test.mjs     extraction and link-reader tests
│   ├── inbox.test.mjs      token, email, store and client tests
│   ├── guide.test.mjs      guide coverage, search and checklist tests
│   ├── discover.test.mjs   source parsing, dedupe, ranking and endpoint tests
│   ├── ocr.test.mjs        image line assembly tests
│   ├── pdf.test.mjs        PDF line assembly tests
│   └── fixtures/enrich/    saved job pages for extraction tests
├── vendor/paddleocr/       vendored OCR worker, WASM runtime and models
├── vendor/pdfjs/           vendored PDF text reader, CMaps and standard fonts
├── icons/                  app icon, favicons, social card
├── CONTRIBUTING.md         setup, checks and contribution rules
├── LICENSE                 MIT
├── .github/                issue forms, PR template, CI checks
└── vercel.json             static routing, security headers, function limits
```

When changing precached assets, bump `CACHE_NAME` in `sw.js`. The worker is network-first and falls back to cache when the server is unavailable or returns a non-OK response, so an installed app keeps opening offline.

---

## Status and roadmap

Kazi is an MVP built around one person's job search, designed so it can be used by others. See [PLAN.md](PLAN.md) for the product plan, architecture notes and the road to sync, email integration and richer capture.

Phase 0 is in place: one-link and batch capture, public-page enrichment, duplicate checks, local CV match reasons and editable results. Phase 1a adds the optional token inbox and Gmail bridge. Phase 2 adds manual public-role discovery from ReliefWeb, UNDP, Jobweb Uganda and public ATS boards, with local watchlists and forwarded alerts. On-device text reading now covers screenshots and forwarded fliers. Reply status, deadlines and follow-up reminders are already part of the tracker. Next:

- Phase 4: optional bring-your-own AI key, with a small free quota.
- Outlook bridge or an optional forwarding alias.
- Real-device notification scheduling and install prompts.
- Optional encrypted backup and hosted, opt-in sync for multi-device use.

---

## Use it, fork it, change it

Kazi is public and MIT-licensed. Anyone can:

- use the [live app](https://kazi-joshuaajuna05-6109s-projects.vercel.app),
- fork the [repository](https://github.com/VolumeBrownlee/kazi) and change it,
- deploy their own copy for a team, a community or themselves,
- contribute a fix, a parser rule or a feature back upstream.

### Deploy your own copy

1. Fork [VolumeBrownlee/kazi](https://github.com/VolumeBrownlee/kazi).
2. Import the fork at [vercel.com/new](https://vercel.com/new). Leave the **Root Directory** as the repository root and the framework preset as **Other**.
3. Deploy. There is no build command and no account system. The core app needs no database; the optional email inbox uses Upstash when you configure it.

AI is optional. Without `AI_API_KEY`, the deployment still works and uses the local parsers and generators. To enable AI, add the variables described in [Publish it](#publish-it), then redeploy.

### Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the checks, the project map and the design and privacy rules. Small fixes can go straight to a pull request. For a larger feature, open an issue first so the approach can be agreed before you build it.

Bug reports, feature requests, parser examples and accessibility notes are all useful. If you are not sure where to start, open an issue and ask.

## License

MIT — see [LICENSE](LICENSE). You can use, modify and distribute Kazi, including commercially, as long as the copyright notice is kept. The vendored readers keep their own licences: PaddleOCR and PaddleOCR.js are Apache-2.0, ONNX Runtime is MIT, and PDF.js is Apache-2.0. See `vendor/paddleocr/` and `vendor/pdfjs/`.
