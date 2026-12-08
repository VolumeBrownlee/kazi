/* Kazi — on-device text reading for job screenshots.
   The OCR runtime is vendored in vendor/paddleocr and runs in a Web Worker.
   Images never leave the device; nothing is fetched until the person asks. */

/* The version folder is part of the URL on purpose: vendor responses are cached
   immutably and carry a CSP header, so a policy change must get a new path. */
const OCR_BASE = 'vendor/paddleocr/0.4.2/';
const OCR_VERSION = 'paddleocr-0.4.2-ppocrv6-tiny';
const DET_MODEL = 'PP-OCRv6_tiny_det';
const REC_MODEL = 'PP-OCRv6_tiny_rec';

let enginePromise = null;

function assetUrl(path) {
  return new URL(path, document.baseURI).href;
}

function pipelineConfig() {
  const base = assetUrl(OCR_BASE);
  return {
    pipelineName: 'OCR',
    raw: {},
    warnings: [],
    unsupportedFeatures: [],
    modelSelection: {
      textDetectionModelName: DET_MODEL,
      textRecognitionModelName: REC_MODEL
    },
    assets: {
      det: { url: new URL('models/pp-ocrv6-tiny-det.tar', base).href },
      rec: { url: new URL('models/pp-ocrv6-tiny-rec.tar', base).href }
    },
    runtimeDefaults: {
      text_det_limit_side_len: 960,
      text_det_limit_type: 'max',
      text_det_max_side_limit: 4000,
      text_det_thresh: 0.3,
      text_det_box_thresh: 0.6,
      text_det_unclip_ratio: 2,
      text_rec_score_thresh: 0
    },
    pipelineBatchSize: 1,
    textDetectionBatchSize: 1,
    textRecognitionBatchSize: 4
  };
}

class OcrWorkerClient {
  constructor(url, { onFatal = null } = {}) {
    this.worker = new Worker(url, { type: 'module' });
    this.nextId = 1;
    this.pending = new Map();
    this.onFatal = onFatal;
    this.worker.onmessage = event => {
      const message = event.data;
      if (!message || message.kind !== 'worker-transport-response') return;
      const entry = this.pending.get(message.requestId);
      if (!entry) return;
      this.pending.delete(message.requestId);
      if (message.status === 'success') {
        entry.resolve(message.payload);
        return;
      }
      const error = new Error(message.error?.message || 'The image reader stopped unexpectedly.');
      error.name = message.error?.name || 'Error';
      entry.reject(error);
    };
    this.worker.onerror = event => {
      const error = new Error(event.message || 'The image reader could not start.');
      this.dispose(error);
      if (this.onFatal) this.onFatal(error);
    };
  }

  request(type, payload, transferables = []) {
    const requestId = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.worker.postMessage({
        kind: 'worker-transport-request',
        type,
        payload,
        requestId
      }, transferables);
    });
  }

  rejectAll(error) {
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  dispose(error = new Error('The image reader was closed.')) {
    try { this.worker.terminate(); } catch { /* already gone */ }
    this.rejectAll(error);
  }
}

async function createEngine({ onProgress } = {}) {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    onProgress?.({ stage: 'loading' });
    const client = new OcrWorkerClient(
      assetUrl(`${OCR_BASE}worker.js`),
      { onFatal: () => { enginePromise = null; } }
    );
    try {
      await client.request('init', {
        options: {
          pipelineConfig: pipelineConfig(),
          ortOptions: {
            backend: 'wasm',
            wasmPaths: assetUrl(`${OCR_BASE}wasm/`),
            numThreads: 1,
            simd: true
          }
        }
      });
      onProgress?.({ stage: 'ready' });
      return client;
    } catch (error) {
      client.dispose();
      throw error;
    }
  })().catch(error => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

function boxFromItem(item, index) {
  const text = String(item?.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const poly = Array.isArray(item?.poly) ? item.poly.filter(point => Array.isArray(point) && point.length >= 2) : [];
  if (!poly.length) return null;
  const xs = poly.map(point => Number(point[0])).filter(Number.isFinite);
  const ys = poly.map(point => Number(point[1])).filter(Number.isFinite);
  if (!xs.length || !ys.length) return null;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...xs) - x;
  const height = Math.max(...ys) - y;
  if (width <= 0 || height <= 0) return null;
  return {
    text,
    score: Number(item?.score ?? 0),
    x,
    y,
    width,
    height,
    index
  };
}

/* Group boxes that sit on the same visual line, then read left to right. */
export function groupOcrRows(items, { minScore = 0.3 } = {}) {
  const boxes = (Array.isArray(items) ? items : [])
    .map(boxFromItem)
    .filter(Boolean)
    .filter(box => !Number.isFinite(box.score) || box.score >= minScore)
    .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));

  const rows = [];
  for (const box of boxes) {
    let target = null;
    for (const row of rows) {
      const overlap = Math.max(0, Math.min(box.y + box.height, row.y + row.height) - Math.max(box.y, row.y));
      const smallest = Math.min(box.height, row.height);
      if (smallest > 0 && overlap / smallest >= 0.5) {
        target = row;
        break;
      }
    }
    if (!target) {
      rows.push({
        y: box.y,
        height: box.height,
        boxes: [box]
      });
      continue;
    }
    target.boxes.push(box);
    const bottom = target.y + target.height;
    const boxBottom = box.y + box.height;
    target.y = Math.min(target.y, box.y);
    target.height = Math.max(bottom, boxBottom) - target.y;
  }

  return rows
    .sort((a, b) => a.y - b.y)
    .map(row => row.boxes.sort((a, b) => a.x - b.x));
}

export function ocrItemsToText(items, options = {}) {
  return groupOcrRows(items, options)
    .map(row => row.map(box => box.text).join(' '))
    .filter(Boolean)
    .join('\n');
}

export async function readImages(files, { onProgress } = {}) {
  const images = (Array.isArray(files) ? files : [])
    .filter(file => file && typeof file.type === 'string' && file.type.startsWith('image/'));
  if (!images.length) {
    throw new Error('Add a screenshot or photo first.');
  }

  const client = await createEngine({ onProgress });
  const pieces = [];
  const failures = [];

  for (let index = 0; index < images.length; index += 1) {
    onProgress?.({ stage: 'reading', index: index + 1, total: images.length });
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(images[index]);
      const results = await client.request('predict', {
        sources: [{ kind: 'imageBitmap', imageBitmap: bitmap }],
        params: {}
      }, [bitmap]);
      bitmap = null;
      const text = ocrItemsToText(results?.[0]?.items || []);
      if (text) pieces.push(text);
    } catch (error) {
      failures.push(error);
    } finally {
      bitmap?.close?.();
    }
  }

  if (!pieces.length) {
    const error = failures[0] || new Error('No readable text was found in that image.');
    throw error;
  }
  return {
    text: pieces.join('\n\n'),
    failures,
    version: OCR_VERSION
  };
}
