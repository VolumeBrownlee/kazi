# On-device OCR runtime

This folder holds the vendored reader used by **Read text from image** in the
capture screen. It runs entirely in the browser. Images are never uploaded.

Kazi keeps these files on its own origin so the reader works offline after the
first download and does not depend on a third-party CDN. The folder is not
precached with the app shell; the service worker caches it after the first use.

## Contents

| File | Source | Version | Licence |
| --- | --- | --- | --- |
| `0.4.2/worker.js` | `@paddleocr/paddleocr-js` worker entry | 0.4.2 | Apache-2.0 |
| `0.4.2/wasm/ort-wasm-simd-threaded.jsep.*` | `onnxruntime-web` | 1.24.3 | MIT |
| `0.4.2/models/pp-ocrv6-tiny-det.tar` | PaddleOCR PP-OCRv6 tiny detection model | 2026 release | Apache-2.0 |
| `0.4.2/models/pp-ocrv6-tiny-rec.tar` | PaddleOCR PP-OCRv6 tiny recognition model | 2026 release | Apache-2.0 |

The version folder is part of every URL because these files are served
immutably and the worker response carries the app's CSP header. Bump the folder
whenever the runtime, models or the worker's CSP needs to change; otherwise a
browser that cached the old response keeps the old policy.

## CSP

The ONNX Runtime WebAssembly glue uses generated functions, so `vercel.json`
allows `'unsafe-eval'` alongside `'wasm-unsafe-eval'` in `script-src`. It also
allows `data:` in `connect-src` for the runtime's adapter probe. The policy still
blocks inline and third-party scripts, and the worker only loads files from this
same-origin folder. If a future runtime stops using generated functions, remove
the allowance in the same change that bumps this folder.

The model names inside each tar must stay `PP-OCRv6_tiny_det` and
`PP-OCRv6_tiny_rec`; `js/ocr.js` checks those names.

## Updating

1. Create a new version folder, for example `0.5.0/`.
2. Take the new worker entry from the `dist/assets/` folder of the
   `@paddleocr/paddleocr-js` package and save it as `worker.js`.
3. Copy the matching `onnxruntime-web` `ort-wasm-simd-threaded.jsep.mjs` and
   `.wasm` files into `wasm/`.
4. Download the detection and recognition tar files from the PaddleOCR model
   repository into `models/`.
5. Point `OCR_BASE` in `js/ocr.js` at the new folder, bump `OCR_CACHE` in
   `sw.js` (so the old runtime is dropped and the new one is fetched) and update
   this table.
6. Check the licence files and the first-use size note in the capture screen.
7. Remove the old version folder once production has moved on.

Model downloads:
`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_tiny_det_onnx_infer.tar`
and
`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_tiny_rec_onnx_infer.tar`.

PaddleOCR and PaddleOCR.js are Apache-2.0; see `LICENSE-PaddleOCR`.
ONNX Runtime is MIT; see `LICENSE-ONNXRuntime`.
