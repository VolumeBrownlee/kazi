/* Kazi — on-device text reading for PDFs.
   The PDF.js runtime is vendored in vendor/pdfjs and runs in a Web Worker.
   Files never leave the device; nothing is fetched until the person asks. */

/* The version folder is part of the URL on purpose: vendor responses are cached
   immutably and carry a CSP header, so a policy change must get a new path. */
const PDF_BASE = 'vendor/pdfjs/6.5.438/';
const PDF_VERSION = 'pdfjs-6.5.438';

export const PDF_LIMITS = {
  files: 3,
  pages: 40,
  characters: 80000
};

let pdfjsPromise = null;

function assetUrl(path) {
  return new URL(path, document.baseURI).href;
}

function number(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

/* Turn the text items from one PDF page into lines. PDF.js emits items in
   content-stream order, which is usually reading order; a change of baseline
   starts a new line. Items on the same line are separated when there is a
   visible gap, so split words do not run together. */
export function pdfItemsToText(items) {
  const lines = [];
  let line = '';
  let lastY = null;
  let lastHeight = 0;
  let lastX = null;
  let lastWidth = 0;

  const flush = () => {
    const text = line.replace(/\s+/g, ' ').trim();
    if (text) lines.push(text);
    line = '';
  };

  for (const item of Array.isArray(items) ? items : []) {
    const text = typeof item?.str === 'string' ? item.str : '';
    if (!text) {
      if (item?.hasEOL) {
        flush();
        lastY = null;
      }
      continue;
    }

    const transform = Array.isArray(item.transform) ? item.transform : null;
    const y = transform ? number(transform[5], lastY ?? 0) : lastY;
    const height = number(item.height) || (transform ? Math.hypot(number(transform[2]), number(transform[3])) : 0) || 10;
    const sameLine = lastY == null || Math.abs(y - lastY) <= Math.max(2, Math.min(height, lastHeight || height) * 0.5);
    if (!sameLine) flush();

    if (line && !/\s$/.test(line) && !/^\s/.test(text)) {
      const x = transform ? number(transform[4]) : null;
      const gap = lastX != null && x != null ? x - (lastX + lastWidth) : 0;
      const needsSpace = !transform || gap > Math.max(1, Math.min(height, lastHeight || height) * 0.12);
      if (needsSpace) line += ' ';
    }

    line += text;
    lastY = y;
    lastHeight = height;
    lastX = transform ? number(transform[4]) : null;
    lastWidth = number(item.width);

    if (item.hasEOL) {
      flush();
      lastY = null;
    }
  }

  flush();
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(assetUrl(`${PDF_BASE}pdf.min.mjs`))
      .then(lib => {
        lib.GlobalWorkerOptions.workerSrc = assetUrl(`${PDF_BASE}pdf.worker.min.mjs`);
        return lib;
      })
      .catch(error => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

function friendlyPdfError(error) {
  if (error?.name === 'PasswordException') {
    return new Error('That PDF is password-protected. Save it as evidence, or paste its text another way.');
  }
  if (error?.name === 'InvalidPDFException') {
    return new Error('That file is not a readable PDF.');
  }
  return error;
}

export async function readPdfs(files, { onProgress } = {}) {
  const pdfs = (Array.isArray(files) ? files : [])
    .filter(file => file && file.type === 'application/pdf')
    .slice(0, PDF_LIMITS.files);
  if (!pdfs.length) {
    throw new Error('Add a PDF first.');
  }

  onProgress?.({ stage: 'loading' });
  const pdfjs = await loadPdfjs();
  const pieces = [];
  const failures = [];
  const empty = [];
  let characters = 0;
  let truncated = false;

  for (let index = 0; index < pdfs.length; index += 1) {
    if (characters >= PDF_LIMITS.characters) {
      truncated = true;
      break;
    }

    const file = pdfs[index];
    let doc = null;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      doc = await pdfjs.getDocument({
        data,
        cMapUrl: assetUrl(`${PDF_BASE}cmaps/`),
        cMapPacked: true,
        standardFontDataUrl: assetUrl(`${PDF_BASE}standard_fonts/`),
        isEvalSupported: false,
        verbosity: 0
      }).promise;

      const totalPages = doc.numPages;
      const pages = Math.min(totalPages, PDF_LIMITS.pages);
      if (pages < totalPages) truncated = true;
      const pageTexts = [];
      let sawText = false;

      for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
        if (characters >= PDF_LIMITS.characters) {
          truncated = true;
          break;
        }
        onProgress?.({
          stage: 'reading',
          index: index + 1,
          total: pdfs.length,
          page: pageNumber,
          pages
        });
        const page = await doc.getPage(pageNumber);
        try {
          const content = await page.getTextContent();
          const text = pdfItemsToText(content.items);
          if (!text) continue;
          sawText = true;
          const room = PDF_LIMITS.characters - characters;
          const clipped = text.length > room ? text.slice(0, room) : text;
          pageTexts.push(clipped);
          characters += clipped.length + 2;
          if (clipped.length < text.length) {
            truncated = true;
            break;
          }
        } finally {
          page.cleanup();
        }
      }

      if (sawText) pieces.push(pageTexts.join('\n\n'));
      else empty.push(file.name);
    } catch (error) {
      failures.push({ name: file.name, error: friendlyPdfError(error) });
    } finally {
      try { await doc?.destroy(); } catch { /* already closed */ }
    }
  }

  if (!pieces.length) {
    if (empty.length) {
      throw new Error(empty.length === 1
        ? 'That PDF has no selectable text. It may be a scan — save it as evidence, or read its pages as screenshots.'
        : 'Those PDFs have no selectable text. They may be scans — save them as evidence, or read their pages as screenshots.');
    }
    throw failures[0]?.error || new Error('No readable text was found in that PDF.');
  }

  return {
    text: pieces.join('\n\n'),
    failures,
    empty,
    truncated,
    version: PDF_VERSION
  };
}
