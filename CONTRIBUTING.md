# Contributing to Kazi

Thanks for wanting to make Kazi better. It is a small, zero-dependency, local-first app, and contributions of every size are welcome.

## Ways to help

- Use it and tell us where it is confusing.
- Report a bug with steps to reproduce.
- Suggest a feature or a parser rule.
- Improve copy, accessibility or the visual system.
- Send a pull request for a fix or a feature.

For anything larger than a small fix, open an issue first so we can agree on the shape before you spend time.

## Ground rules

Kazi is built around a few promises. A change should keep them:

1. **Local-first.** Records stay in `localStorage`; attachments stay in IndexedDB. There is no account. The optional token inbox holds only forwarded, labelled emails for 14 days and is not a workspace database.
2. **Private by default.** No analytics, trackers, third-party fonts, CDNs or background network calls. AI stays opt-in and off by default. Link reading happens only after the person presses **Read links**, sends only the selected URLs, and never stores the page. Email is pulled only when the person presses **Check email**, and only labelled messages reach the server. Discovery runs only when the person presses **Check public sources**, fetches only fixed public sources, and keeps watchlists in the browser. A new discovery source must be a published RSS feed or API, allow the path in `robots.txt`, and not prohibit reuse in its terms; otherwise use the forwarded-alert path, not a scraper. Screenshot reading happens only after the person presses **Read text from image**, and PDF reading only after **Read text from PDF**. Both use vendored same-origin runtimes and never upload the file.
3. **No key in the browser.** AI calls go through `api/ai.js`; keys live in server environment variables.
4. **Works offline.** The shell is precached by `sw.js`; new runtime assets need a cache version bump.
5. **Phone first.** Test at 390px wide before desktop.
6. **Accessible.** Keyboard reachable, visible focus, sensible labels, contrast, reduced motion.
7. **Calm design.** Bone/ink ground; cobalt only for actions; marigold only for time; muted red only for dated consequences. Archivo + IBM Plex Mono. No shadows, gradients, generic pills or radii above 4px.
8. **No new dependencies without discussion.** The app is plain HTML, CSS and ES modules with no build step. A dependency needs a very good reason.

## Set up

Fork the repository, then:

```bash
git clone https://github.com/<your-user>/kazi.git
cd kazi
npm run serve
# open http://localhost:4180
```

There is no install step and no build. If you do not have npm, `python3 -m http.server 4180` works.

Run the checks before opening a pull request:

```bash
npm test
for file in js/*.js api/*.js sw.js; do node --check "$file"; done
```

## Where things live

| Path | What it does |
| --- | --- |
| `index.html` | App shell, navigation, SVG sprite |
| `js/app.js` | Routing, views, forms and interactions |
| `js/store.js` | State, persistence, migrations, demo data, export |
| `js/guide.js` | Feature registry, guide topics, start-here checklist and releases |
| `js/discover.js` | Discovery sources, watchlists, ranking, cache and client |
| `js/parse.js` | Pure job/reply/date parsers |
| `js/cv.js` | CV and cover rendering, keyword tailoring |
| `js/url.js` | URL canonicalisation and duplicate keys |
| `js/enrich.js` | Link-reading client, batch pool and merge rules |
| `js/inbox.js` | Token-inbox client, token creation and email text |
| `js/ai.js` | Opt-in AI client |
| `js/ocr.js` | On-device screenshot reader and line assembly |
| `js/pdf.js` | On-device PDF text reader and line assembly |
| `vendor/paddleocr/` | Vendored OCR worker, WASM runtime, models and licences |
| `vendor/pdfjs/` | Vendored PDF text reader, CMaps, standard fonts and licences |
| `api/ai.js` | Server-side AI proxy |
| `api/enrich.js` | Stateless link reader |
| `api/inbox.js` | Token inbox endpoint and rate limits |
| `api/discover.js` | Public-role discovery endpoint and rate limits |
| `api/_discover.js` | Fixed-source RSS and ATS adapters |
| `api/_inbox.js` | Token validation, email sanitising and retention |
| `api/_inbox-store.js` | Upstash-compatible list store and rate limits |
| `api/_extract.js` | JSON-LD/Open Graph/HTML extraction |
| `api/_url-safety.js` | Target validation and SSRF protections |
| `integrations/gmail-bridge.gs` | Apps Script bridge for labelled Gmail |
| `docs/email-bridge.html` | Public email setup and privacy notes |
| `steady.css` | Active visual system |
| `sw.js` | Offline shell and share target |
| `tests/parse.test.mjs` | Parser tests |
| `tests/enrich.test.mjs` | Extraction and link-reader tests |
| `tests/inbox.test.mjs` | Token, email, store and client tests |
| `tests/guide.test.mjs` | Guide coverage, search and checklist tests |
| `tests/discover.test.mjs` | Source parsing, dedupe, ranking and endpoint tests |
| `tests/ocr.test.mjs` | Screenshot line assembly tests |
| `tests/pdf.test.mjs` | PDF line assembly tests |
| `tests/fixtures/enrich/` | Saved job pages used by the extraction tests |

The README has the full project map and the data/privacy model.

## Add a parser rule

`js/parse.js` is pure: text in, fields out. No DOM and no network.

1. Add the smallest rule that covers the real message shape.
2. Add a test to `tests/parse.test.mjs` with a realistic example.
3. Keep existing fields stable; do not let a new rule overwrite a value the user has edited.
4. Run `npm test`.

If a rule is specific to one job board, keep it narrow and document the example in the test.

## Add a feature

1. Open an issue describing the problem, not only the solution.
2. Keep state changes in `js/store.js` and add a migration if the stored shape changes.
3. Keep the feature usable offline and without AI.
4. Test at 390px and at desktop width.
5. Check keyboard order, focus, labels, contrast and reduced motion.
6. Update the guide topic for the screen or workflow you changed (see below), and the README if behavior or setup changes.
7. If you add or rename a precached file, bump `CACHE_NAME` in `sw.js`.

## Learning content is part of the feature

`js/guide.js` is the single source of truth for the in-app manual, the Today start-here path and What's New. A user-facing change is not finished until the guide matches it.

1. **Update the affected topic.** Change its steps, tip, route, labels and keywords in `js/guide.js` so a new person can still complete the task. Add a topic if the change introduces a new screen or workflow.
2. **Bump the version.** Increase `GUIDE_VERSION` by one and add a `GUIDE_RELEASES` entry with the date and a plain-language summary. Mark changed topics with the new `version`; only those show as new.
3. **Keep the checklist honest.** `guideChecklist()` must derive progress from real records, not demo records, and each step must have a working destination. Add or update its test when the underlying data changes.
4. **Keep deep links valid.** Topic ids are URLs (`#/guide/<id>`). Do not rename an id without updating the contextual help links in `js/app.js`.
5. **Add the help link.** A main screen gets a `helpLink('<topic>')` beside its title or actions. Use an aria-label that describes the screen, not "help".
6. **Run `npm test`.** `tests/guide.test.mjs` checks the registry shape, category coverage, version ordering and checklist logic.

The tone is practical and calm. Say what the person can do, what stays private, and what an optional feature does not do. Avoid marketing claims, implementation details and screenshots that will age.

## Link-reading changes

The link reader is stateless and deliberately narrow. Keep it that way:

1. **Fetch only the URL the person chose.** Do not crawl links found on the page, submit forms, send cookies, or reuse a session.
2. **Keep the SSRF guards.** `api/_url-safety.js` rejects non-HTTP protocols, credentials in URLs, private/loopback/link-local addresses and unusual ports. Every redirect is validated again. Do not bypass DNS pinning or `autoSelectFamily`.
3. **Keep the limits.** 6 seconds, 1.5 MB, three redirects, HTML content type only, request body under 2 KB. A new limit needs a test.
4. **Never store page content.** The in-memory cache holds parsed fields for an hour; logs contain only host, status, duration, extraction type and byte count.
5. **Prefer structured data.** Extraction order is JSON-LD `JobPosting`, then Open Graph/HTML, then the URL slug. A site-specific rule must be narrow and covered by a fixture.
6. **Degrade gracefully.** A blocked or failed page returns a link fallback so the person can still capture the job by hand.

Add fixtures under `tests/fixtures/enrich/` with a short comment in `tests/enrich.test.mjs` naming the real page shape. Fixtures must be public pages, stripped of personal data, and small enough to read in review. Run `npm test` and `node --check api/enrich.js api/_extract.js api/_url-safety.js js/enrich.js js/url.js`.

## Email bridge changes

The token inbox is optional and deliberately small. Keep it that way:

1. **Never widen access.** The Gmail bridge reads only messages carrying the chosen label. Do not add full-inbox search, `gmail.readonly`, OAuth scopes or background polling.
2. **Keep the token a capability.** Validate the `kzi_` token, hash it with SHA-256, and use only the hash as the storage key. Never log the token; never return it from the API.
3. **Keep the limits.** 96 KB request body, 12,000 stored characters, 20 messages, 14-day TTL, 40/hour per IP, 60/hour per token, 120 reads/hour per token. A new limit needs a test.
4. **Sanitise before storage.** HTML is converted to text; scripts, styles, images, tracking pixels and attachments are discarded. Do not render email HTML in the app.
5. **Do not cache mailbox responses.** `sw.js` skips `/api/` and the endpoint sends `Cache-Control: no-store`.
6. **Fail closed and stay optional.** Without the Upstash variables the endpoint returns `503`; the local tracker must keep working.

Run `npm test` and `node --check api/inbox.js api/_inbox.js api/_inbox-store.js js/inbox.js`. Test the Apps Script separately in a throwaway Google account before changing the committed script.

## AI changes

AI is optional. A contribution must not make it required, send data in the background, or put a provider key in client code. Test both paths: with `AI_API_KEY` unset (local fallback) and with a mock or real provider. Never commit `.env` files or keys.

## Pull requests

Keep a pull request focused. Describe:

- the problem and the change,
- what you tested and on which browser/device,
- anything that affects privacy, storage, accessibility or offline behavior.

Small, clear pull requests are easier to review and merge.

## Questions

Open an issue or start a discussion. Be decent; assume good faith.
