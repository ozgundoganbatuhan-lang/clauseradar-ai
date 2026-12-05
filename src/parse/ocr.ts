/**
 * OCR for scanned contracts (photos, image-only PDFs). Runs entirely in the browser with tesseract.js; the engine,
 * the WebAssembly core and the English model are served from our own origin (/ocr/, copied by scripts/copy-ocr.mjs),
 * so the image is never uploaded and no third-party CDN is contacted. Loaded only when a scan is actually needed.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

export type OcrProgress = (message: string) => void;

/** Upper bound so a 200-page scan cannot freeze the tab; the first pages hold most commercial terms. */
export const OCR_MAX_PAGES = 12;

export interface OcrResult {
  text: string;
  /** Mean tesseract word confidence, 0-100. */
  confidence: number;
  pages: number;
  /** Pages skipped because of OCR_MAX_PAGES. */
  skipped: number;
}

type Source = HTMLCanvasElement | Blob;

export async function ocrImages(sources: Source[], onProgress?: OcrProgress, skipped = 0): Promise<OcrResult> {
  const { createWorker, OEM } = await import('tesseract.js');
  const base = `${import.meta.env.BASE_URL ?? '/'}ocr`;
  let page = 0;
  onProgress?.('Loading the on-device text reader…');
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(`Reading scanned page ${page} of ${sources.length} on your device… ${Math.round(m.progress * 100)}%`);
    },
  });
  try {
    const texts: string[] = [];
    let confSum = 0;
    for (const src of sources) {
      page++;
      onProgress?.(`Reading scanned page ${page} of ${sources.length} on your device…`);
      const { data } = await worker.recognize(src);
      texts.push(data.text.trim());
      confSum += data.confidence;
    }
    return { text: texts.join('\n\n'), confidence: Math.round(confSum / Math.max(1, sources.length)), pages: sources.length, skipped };
  } finally {
    await worker.terminate();
  }
}

/** Render PDF pages to canvases for OCR (scale 2 ≈ 150-200 dpi for A4/Letter, enough for 10-12 pt body text). */
export async function renderPdfPages(doc: PDFDocumentProxy): Promise<{ canvases: HTMLCanvasElement[]; skipped: number }> {
  const n = Math.min(doc.numPages, OCR_MAX_PAGES);
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot render the scanned PDF.');
    await page.render({ canvasContext: ctx, viewport }).promise;
    canvases.push(canvas);
  }
  return { canvases, skipped: doc.numPages - n };
}
