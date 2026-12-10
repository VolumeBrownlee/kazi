# On-device PDF reader

This folder holds the vendored reader used by **Read text from PDF** in the
capture screen. It extracts selectable text in a Web Worker. Files are never
uploaded.

Kazi keeps these files on its own origin so the reader works offline after the
first download and does not depend on a third-party CDN. The folder is not
precached with the app shell; the service worker caches it after the first use
in `kazi-pdf-v1`.

## Contents

| File | Source | Version | Licence |
| --- | --- | --- | --- |
| `6.5.438/pdf.min.mjs` | `pdfjs-dist` main build | 6.5.438 | Apache-2.0 |
| `6.5.438/pdf.worker.min.mjs` | PDF.js worker build | 6.5.438 | Apache-2.0 |
| `6.5.438/cmaps/` | PDF.js character maps | 6.5.438 | Apache-2.0 and Adobe |
| `6.5.438/standard_fonts/` | PDF.js standard font data | 6.5.438 | Foxit and Liberation |

The version folder is part of every URL because these files are served
immutably. Bump the folder whenever the runtime changes; otherwise a browser
that cached the old response keeps it. The CMaps and standard fonts are fetched
only when a PDF needs them; the reader itself downloads about 2 MB on first use.

## CSP

No extra CSP allowances are needed for text extraction. PDF.js is loaded as a
same-origin ES module and its worker as a same-origin module worker, which
`script-src 'self'` and `worker-src 'self'` already allow. `js/pdf.js` passes
`isEvalSupported: false`, so the reader does not use `eval`. CMaps and standard
fonts are fetched from this folder, covered by `connect-src 'self'`.

## Updating

1. Create a new version folder, for example `6.6.0/`.
2. Copy `pdf.min.mjs` and `pdf.worker.min.mjs` from the `build/` folder of the
   `pdfjs-dist` package.
3. Copy the matching `cmaps/` and `standard_fonts/` folders.
4. Point `PDF_BASE` in `js/pdf.js` at the new folder, bump `PDF_CACHE` in
   `sw.js` and update this table.
5. Update the licence files here and the first-use size note in the capture
   screen.
6. Remove the old version folder once production has moved on.

PDF.js is Apache-2.0; see `LICENSE-pdfjs`. The CMaps carry an Adobe licence;
see `LICENSE-CMAPS`. The standard fonts carry Foxit and Liberation licences;
see `LICENSE-FOXIT` and `LICENSE-LIBERATION`.
