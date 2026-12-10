# Kazi — product plan

**Job search, under control.**

## 1. The problem

Job seekers do not lack job listings. They lack a reliable place to keep the whole search:

- WhatsApp forwards with a role, a deadline and a contact, buried under three days of chat.
- Screenshots saved to a camera roll and never looked at again.
- Spreadsheets that track a company name but not the reply that arrived, the interview date, the CV version sent, or the follow-up that was promised.
- LinkedIn's saved jobs, email, notes and documents all living in different products.

Existing trackers cover fragments. A general-purpose spreadsheet can hold anything but reminds you of nothing. Kazi is a focused command centre for the period between hearing about a job and accepting an offer.

## 2. Product principles

1. **Phone first, not phone adapted.** Capture, triage and follow-up must be comfortable one-handed on a small screen. Desktop is the place to edit a CV.
2. **Capture must be cheap.** If saving a job takes more than a few seconds, it will not happen. Paste or share, confirm, done.
3. **The app should tell you what needs you.** A list of applications is storage. Deadlines, stale applications and unanswered replies are the product.
4. **No black boxes.** Tailoring shows matched and missing keywords. Reply classification shows why it reached its conclusion and lets you correct it.
5. **Local-first, no lock-in.** There is no account or analytics. Server helpers are optional and run only when the user chooses an action. Backups are readable JSON with attachments, and CSV is available for escape.
6. **Calm, not gamified.** No streak pressure, confetti or red badges for their own sake. The interface should reduce anxiety, not manufacture it.
7. **Zero dependencies.** Static HTML, CSS and ES modules. No build step, no supply chain, no CDN. It should still open in five years.

## 3. MVP scope (delivered)

### Capture
- Paste text, a link or both.
- Attach screenshots, PDFs and documents.
- Read text from screenshots, photos and forwarded fliers on the device; the image is never uploaded.
- Read selectable text from PDF adverts on the device; the file is never uploaded. Scanned PDFs stay as evidence.
- Parse role, company, location, deadline, source, contact email/phone and notes.
- Android share target (multipart POST) stores the payload and opens Kazi's capture flow.
- Optional Gmail bridge: label job alerts, run a short Apps Script in your own account, and pull only those messages on demand.
- Manual capture remains the fallback everywhere.

### Pipeline
- Statuses: captured, to apply, applied, interviewing, offer, rejected, withdrawn, accepted, talent pool.
- List and board views, source filter, search, status counts.
- Job detail with notes, contacts, timeline, documents and next actions.
- Edit, archive and restore, delete, mark applied.
- Deadline and stale-application signals.

### Communication
- Paste an email reply.
- Classify intent: interview, rejection, offer, request, acknowledgement, unknown.
- Extract dates and suggest a next step.
- Log the reply and event on the application timeline.

### CV studio
- Master profile with experience, education, projects, skills, certifications and languages.
- Multiple CVs, autosaving editor, live preview.
- Tailor a copy per job with transparent keyword matching.
- Summary suggestions grounded in the job description.
- Cover letter drafts tied to a job, with autosave.
- Print/PDF layout and downloadable Word-compatible HTML.

### Organisation
- Today dashboard: overdue, due now, waiting on you, interview agenda.
- Calendar with month view, agenda and ICS export.
- People directory derived from application contacts.
- Insights: funnel, sources, response and interview rates.
- Settings: profile, reminders, sample workspace, CSV import/export, JSON backup/restore, storage meter, reset.

### Platform
- Installable PWA with icons, shortcuts and standalone display.
- Offline shell via service worker.
- Responsive layouts down to 320 px.
- Print styles for CVs and cover letters.
- localStorage for state, IndexedDB for attachments.
- No account. Network calls happen only on an explicit action: AI, link reading or email check.

## 4. Architecture

```
index.html ── styles.css
     │
     └── js/app.js  routing, views, DOM events, editors
            ├── js/store.js  state schema, persistence, demo, analytics, export
            ├── js/cv.js     CV/cover model, rendering, tailoring
            ├── js/parse.js  job/reply/date parsing (pure functions)
            ├── js/inbox.js  token-inbox client
            ├── js/ocr.js    on-device image reader (worker client)
            ├── js/pdf.js    on-device PDF text reader (PDF.js client)
            └── js/utils.js  dates, CSV, ICS, files, clipboard
     sw.js  offline cache, share-target POST, notification clicks
     vendor/paddleocr/  vendored OCR worker, WASM runtime and models
     vendor/pdfjs/      vendored PDF text reader, CMaps and standard fonts

Optional serverless helpers:
     api/enrich.js  stateless link reader
     api/inbox.js   token inbox (Upstash REST)
     api/ai.js      opt-in AI proxy
     integrations/gmail-bridge.gs  user-owned Gmail bridge
```

### State
Single versioned object in `localStorage` under `kazi.state.v1`:

- `meta`: onboarding, demo flags, timestamps, last export.
- `profile`: identity, summary, skills, experience, education, projects.
- `applications[]`: role, company, status, dates, source, description, notes, contacts, timeline, documents, intent, archived flag.
- `cvs[]`, `covers[]`: editable documents with job linkage and timestamps.
- `settings`: reminders, default view, demo banner, inbox token and seen message ids, plus discovery feed choices and local watchlists.
- Derived data (attention items, analytics, calendar events, contacts) is computed from state rather than stored twice.

### Files
IndexedDB `kazi-files` holds attachment blobs by id. JSON backups serialise them to data URLs. `kazi-shared` holds the most recent Android share payload until the app consumes it.

### Offline
The worker precaches the shell and uses network-first for same-origin GETs, falling back to cache on network failure, non-OK responses or offline navigation. The readers are large, so each is cached on first use in its own cache (`OCR_CACHE` for `vendor/paddleocr/`, `PDF_CACHE` for `vendor/pdfjs/`) and served cache-first afterwards; app-shell updates do not evict them, and each cache is bumped with its runtime folder. API responses, including the private inbox, are never cached. `CACHE_NAME` must be bumped when precached assets change. Share-target POSTs are handled in the worker and redirected to the app.

### Parsing
`parse.js` is pure and covered by tests. It avoids network services and language models, which keeps the app offline and private. Parsing is heuristic and always editable.

### Privacy
No third-party scripts, fonts, analytics or external requests. The token inbox stores only labelled emails, keyed by a hash of the token, for at most 14 days; it is not a general mailbox. Discovery fetches only selected, fixed public sources when the person presses the button; watchlists and results stay in the browser. Screenshot reading downloads a same-origin OCR runtime once and then runs in a Web Worker; images are never uploaded. PDF reading downloads a same-origin PDF.js runtime once and extracts selectable text in a Web Worker; the file is never uploaded. Backups are unencrypted, so the user is told to treat them as sensitive. Clearing site data is destructive; the UI makes that explicit.

## 5. Roadmap

### 0.1 — MVP (current)
- Complete local workflow from capture to offer.
- CV tailoring and cover drafts.
- Backup/restore, CSV, ICS.
- Offline install and Android share target.
- QA: parser tests, onboarding demo, pipeline, job detail, replies, CV/cover editing, calendar, imports, backup/restore, reset, offline reload, notifications fallback, archive/restore, delete, 320–390 px layouts, Lighthouse 100 accessibility.

### 0.2 — Reduce friction
- **Screenshot text extraction — delivered.** On-device PaddleOCR reads screenshots and forwarded fliers in a Web Worker, fills the normal capture message and runs the local parser. The vendored runtime downloads once and is cached for offline use; images never leave the device.
- **PDF text extraction — delivered.** On-device PDF.js extracts selectable text from PDF adverts in a Web Worker, fills the same capture message and runs the same parser. The vendored reader downloads about 2 MB once and is cached separately for offline use; files never leave the device. Scanned PDFs have no text layer and remain evidence-only.
- **Better share handling.** Multiple shares batched into a review queue.
- **Reply inbox.** A paste queue so several replies can be processed without opening each job first.
- **Smart follow-up suggestions.** Use response times and status age to propose a specific next action.
- **Install and notification onboarding.** Prompt at the right moment, explain browser limits, test notification delivery.
- **Encrypted backup.** Optional passphrase encryption for the JSON export.
- **Accessibility and i18n pass.** Language selection, RTL support, translated parser terms.

### 0.3 — Email capture and calendar
- **Phase 1a — delivered.** Token inbox plus a Gmail Apps Script bridge: the person labels job alerts, the script sends only those messages, and Kazi pulls them on demand. No OAuth review, no mailbox password and no background polling.
- Outlook bridge or an optional forwarding alias for people who do not use Gmail.
- Match replies to applications by sender domain and subject, with a review queue.
- Calendar two-way sync or at least subscription feeds.
- Provider-specific parsing for common ATS emails.

Email capture is opt-in and clearly separated from the local-only core. The token inbox stores only forwarded messages, expires them after 14 days and never receives full mailbox access.

### 0.35 — Public discovery (Phase 2, delivered)
- **Source mix: East Africa first, no keys.** ReliefWeb RSS, UNDP RSS and the Jobweb Uganda job-only RSS feed ship first. Public ATS boards add Greenhouse, Lever, Ashby, Workable and SmartRecruiters. BrighterMonday, Fuzu, LinkedIn and Indeed arrive as forwarded alerts through the existing token inbox, not scrapers.
- **Source vetting.** A feed is added only when it is published as RSS or an API, `robots.txt` allows the path, and the site's terms do not prohibit reuse. Jobweb Uganda passes those checks. Riyow Jobs and The Ugandan Jobline publish feeds but ask for permission before reuse; Great Uganda Jobs and BrighterMonday forbid scraping or aggregation. Those stay out until permission is granted; forwarded alerts remain the route.
- **Normalised shape.** Every source produces `id`, `provider`, `kind` (`feed` or `board`), `sourceId`, `title`, `company`, `location`, `workMode`, `remote`, `salary`, `deadline`, `postedAt`, `description`, `url` and an `eastAfrica` hint. Descriptions are capped at 4,000 characters and boards at 30 roles.
- **`POST /api/discover` contract.** The browser sends `{ feeds: string[], boards: [{ provider, slug, label }] }`. The endpoint validates provider names and slugs, fetches fixed allowlisted URLs in parallel, applies per-source time and byte limits, and returns `{ ok, items, sources, fetchedAt }`. A failed board or feed becomes an error entry in `sources`; the rest still return. Request bodies are capped at 16 KB and rate-limited per IP in memory. No request body, watchlist, result or token is stored or logged.
- **Local watchlists.** `settings.discovery` holds enabled feed ids and up to eight watchlists (`provider`, `slug`, `label`, `addedAt`). They live in `localStorage` and are sent only as identifiers when a check runs. Results cache in `sessionStorage` for six hours for that tab.
- **Dedupe and ranking in the browser.** Canonical URLs and company/role/location keys collapse repeats. Ranking favours East Africa, near deadlines, profile terms, remote work and freshness; roles whose deadline has passed are hidden. No ranking data leaves the device.
- **Review before capture.** **Review & capture** opens the normal capture form with the public fields prefilled. The person edits and saves; Kazi never auto-submits, prefills an employer form or applies on their behalf.
- **Deferred with reasons.** Adzuna covers South Africa only and imposes card, attribution and call limits; Jooble has no Kenya or Uganda coverage and uses per-country keys; Freehire charges for public display and hides original links; Careerjet's redirect model conflicts with direct capture. UN Careers is bot-protected in this environment. Local boards that require permission are not scraped.
- **Non-goals.** No scraping, no cloud browser, no auto-apply, no account requirement, no background polling of sources.

### 0.4 — Multi-device
- Optional hosted account and end-to-end encrypted sync.
- Conflict handling for edits made offline on two devices.
- Shared workspaces for coaches or small job-search groups.
- Native share extensions for iOS.

### 1.0 — Beyond the tracker
- Interview preparation packs generated from the job and CV.
- Offer comparison: salary, location, growth, risk.
- Follow-up cadences and employer research notes.
- Exportable search journal for career coaching.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Browser storage eviction or accidental clearing | Visible backup control, storage meter, install prompt, restore path. |
| Capture is still too manual | Share target, parser improvements, batch queue, on-device image and PDF reading; scanned PDFs still need a screenshot pass. |
| Heuristic parsing misfires | Always show an editable form; never save silently without review. |
| Notification permission denied or unreliable | Daily reminder is optional; Today and calendar remain the source of truth. |
| Data trapped on one device | JSON backup/restore now; encrypted sync later. |
| Email APIs are restrictive and privacy-sensitive | Keep paste-first default; the optional bridge sends only labelled messages, never full mailbox access. |
| Scope creep into a full ATS | Stay focused on one job seeker's next action, not recruiter workflows. |

## 7. Success measures

- A forwarded job can be saved, with deadline and source, in under 30 seconds.
- The user can answer "what needs me today?" without opening another app.
- Every application has a next action or a clear reason to wait.
- A tailored CV can be produced in one session and printed without layout work.
- The workspace survives an offline reload and a browser restart.
- Backup and restore round-trip without losing attachments or dates.
- No horizontal scrolling at 320 px, and no critical accessibility failures.

## 8. Testing

- `npm test` — parser, enrichment, inbox, guide, discovery, OCR and PDF tests.
- Manual smoke tests: onboarding demo, pipeline list/board/search/filter, job detail, status changes, edit, reply analysis, CV tailoring, CV/cover autosave, profile/master CV sync, calendar navigation/export, studio, insights, people, settings, capture, CSV import, backup/restore, reset, print, share target, offline reload, archive/restore, delete, notification fallback.
- Responsive checks at 390, 360 and 320 px across all primary routes.
- Lighthouse accessibility, best practices and SEO audits.
- Service worker cache version check after asset changes.
