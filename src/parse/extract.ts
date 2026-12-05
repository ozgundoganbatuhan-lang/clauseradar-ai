/**
 * Client-side text extraction. Files are parsed in the browser — the original
 * document is never uploaded anywhere.
 */
import type { OcrProgress } from './ocr';

export interface Extracted {
  name: string;
  text: string;
  kind: 'pdf' | 'docx' | 'txt' | 'image';
  pages?: number;
  /** Set when the text came from on-device OCR (scanned PDF or photo). */
  ocr?: { confidence: number; pages: number; skipped: number };
}

const IMAGE = /\.(png|jpe?g|webp|bmp|gif)$/i;

export const MAX_BYTES = 10 * 1024 * 1024;

export async function extractText(file: File, onProgress?: OcrProgress): Promise<Extracted> {
  if (file.size > MAX_BYTES) throw new Error('File is larger than 10 MB.');
  const name = file.name;
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return { name, kind: 'pdf', ...(await pdfText(await file.arrayBuffer(), onProgress)) };
  if (IMAGE.test(lower) || file.type.startsWith('image/')) {
    const { ocrImages } = await import('./ocr');
    const r = await ocrImages([file], onProgress);
    if (r.text.replace(/\s/g, '').length < 40) throw new Error('No readable text was found in this image. Try a sharper, straight-on photo or a text-based PDF.');
    return { name, kind: 'image', text: r.text, pages: 1, ocr: { confidence: r.confidence, pages: 1, skipped: 0 } };
  }
  if (lower.endsWith('.docx')) return { name, kind: 'docx', text: await docxText(await file.arrayBuffer()) };
  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) return { name, kind: 'txt', text: await file.text() };
  throw new Error('Unsupported file type. Please upload a PDF, DOCX or TXT file.');
}

async function pdfText(buf: ArrayBuffer, onProgress?: OcrProgress): Promise<{ text: string; pages: number; ocr?: Extracted['ocr'] }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let line = '';
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = item.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 2 && line) {
        out.push(line.trimEnd());
        line = '';
      }
      line += item.str;
      if (item.hasEOL) {
        out.push(line.trimEnd());
        line = '';
        lastY = null;
      } else lastY = y;
    }
    if (line) out.push(line.trimEnd());
    out.push('');
  }
  const text = out.join('\n');
  if (text.replace(/\s/g, '').length >= 40 * Math.min(doc.numPages, 3)) return { text, pages: doc.numPages };
  // No (or almost no) selectable text: a scanned PDF. Read it with on-device OCR instead of giving up.
  const { ocrImages, renderPdfPages } = await import('./ocr');
  onProgress?.('This PDF is a scan. Preparing the pages for on-device text recognition…');
  const { canvases, skipped } = await renderPdfPages(doc);
  const r = await ocrImages(canvases, onProgress, skipped);
  if (r.text.replace(/\s/g, '').length < 40) throw new Error('This PDF looks like a scan and no readable text was found in it. Try a sharper scan, or a text-based PDF or DOCX.');
  return { text: r.text, pages: doc.numPages, ocr: { confidence: r.confidence, pages: r.pages, skipped } };
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const mammoth = (await import('mammoth/mammoth.browser.js')).default as { extractRawText: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
  const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
  return value;
}
