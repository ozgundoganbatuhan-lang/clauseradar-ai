/**
 * Client-side text extraction. Files are parsed in the browser — the original
 * document is never uploaded anywhere.
 */
export interface Extracted {
  name: string;
  text: string;
  kind: 'pdf' | 'docx' | 'txt';
  pages?: number;
}

export const MAX_BYTES = 10 * 1024 * 1024;

export async function extractText(file: File): Promise<Extracted> {
  if (file.size > MAX_BYTES) throw new Error('File is larger than 10 MB.');
  const name = file.name;
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return { name, kind: 'pdf', ...(await pdfText(await file.arrayBuffer())) };
  if (lower.endsWith('.docx')) return { name, kind: 'docx', text: await docxText(await file.arrayBuffer()) };
  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) return { name, kind: 'txt', text: await file.text() };
  throw new Error('Unsupported file type. Please upload a PDF, DOCX or TXT file.');
}

async function pdfText(buf: ArrayBuffer): Promise<{ text: string; pages: number }> {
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
  if (text.replace(/\s/g, '').length < 40) throw new Error('This PDF has no selectable text (it may be a scan). Please upload a text-based PDF or DOCX.');
  return { text, pages: doc.numPages };
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const mammoth = (await import('mammoth/mammoth.browser.js')).default as { extractRawText: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
  const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
  return value;
}
