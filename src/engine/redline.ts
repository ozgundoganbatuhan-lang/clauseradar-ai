import type { Clause, Finding } from './types';

export type Op = { kind: 'eq' | 'del' | 'ins'; text: string };

const tokenize = (s: string) => s.match(/\s+|[A-Za-z0-9%$€£']+|[^\sA-Za-z0-9]/g) ?? [];

/** Word-level LCS diff. Clauses are short, so O(n·m) is fine and dependency-free. */
export function diffWords(a: string, b: string, tok: (s: string) => string[] = tokenize): Op[] {
  const x = tok(a);
  const y = tok(b);
  const n = x.length;
  const m = y.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: Op[] = [];
  const push = (kind: Op['kind'], text: string) => {
    const last = ops[ops.length - 1];
    if (last && last.kind === kind) last.text += text;
    else ops.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push('eq', x[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push('del', x[i++]);
    else push('ins', y[j++]);
  }
  while (i < n) push('del', x[i++]);
  while (j < m) push('ins', y[j++]);
  return ops;
}

/** Merge whitespace / tiny equal runs that sit between two changes, so the redline reads as phrases. */
export function cleanup(ops: Op[]): Op[] {
  const out: Op[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    const between = i > 0 && i < ops.length - 1 && ops[i - 1].kind !== 'eq' && ops[i + 1].kind !== 'eq';
    if (o.kind === 'eq' && between && o.text.trim().length <= 3) {
      out.push({ kind: 'del', text: o.text }, { kind: 'ins', text: o.text });
    } else out.push({ ...o });
  }
  // Group all del text and all ins text of each change block: "del ins del ins" -> "del ins".
  const merged: Op[] = [];
  let del = '';
  let ins = '';
  const flush = () => {
    if (del) merged.push({ kind: 'del', text: del });
    if (ins) merged.push({ kind: 'ins', text: ins });
    del = ins = '';
  };
  for (const o of out) {
    if (o.kind === 'eq') {
      flush();
      merged.push(o);
    } else if (o.kind === 'del') del += o.text;
    else ins += o.text;
  }
  flush();
  return merged;
}

/** Replace one span: fine-grained word diff when the rewrite is similar, else a clean strike-and-replace. */
export function diffReplacement(before: string, after: string): Op[] {
  const ops = diffWords(before, after);
  const same = ops.filter((o) => o.kind === 'eq').reduce((n, o) => n + o.text.trim().length, 0);
  const ratio = same / Math.max(1, Math.max(before.length, after.length));
  if (ratio < 0.55) return [{ kind: 'del', text: before }, { kind: 'ins', text: after }];
  return cleanup(ops);
}

export interface RedlinedClause {
  clause: Clause;
  revised: string;
  ops: Op[];
  findings: Finding[];
  /** Optional heading and note lines; when set they replace the default "Clause N — heading" line and the finding titles (used by the version comparison export). */
  label?: string;
  notes?: string[];
}

/** Apply each finding's counter-proposal to its quote and render the change as a redline. */
export function buildRedline(clauses: Clause[], findings: Finding[], accepted?: Set<string>): RedlinedClause[] {
  const out: RedlinedClause[] = [];
  for (const clause of clauses) {
    const fs = findings
      .filter((f) => f.clauseId === clause.id && f.suggestion && f.severity !== 'green' && f.verified && (!accepted || accepted.has(f.id)))
      .map((f) => ({ f, at: clause.text.indexOf(f.quote) }))
      .filter((x) => x.at >= 0)
      .sort((a, b) => a.at - b.at);
    if (!fs.length) continue;
    const ops: Op[] = [];
    const used: Finding[] = [];
    let pos = 0;
    let revised = '';
    for (const { f, at } of fs) {
      if (at < pos) continue; // overlapping quote; first one wins
      if (at > pos) {
        ops.push({ kind: 'eq', text: clause.text.slice(pos, at) });
        revised += clause.text.slice(pos, at);
      }
      ops.push(...diffReplacement(f.quote, f.suggestion));
      revised += f.suggestion;
      pos = at + f.quote.length;
      used.push(f);
    }
    if (pos < clause.text.length) {
      ops.push({ kind: 'eq', text: clause.text.slice(pos) });
      revised += clause.text.slice(pos);
    }
    if (revised === clause.text) continue;
    out.push({ clause, revised, ops, findings: used });
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Standalone HTML redline for download (opens in any browser / Word). */
export function redlineHtml(title: string, items: RedlinedClause[], disclaimer: string): string {
  const body = items
    .map(
      (r) =>
        `<section><h3>Clause ${esc(r.clause.id)} — ${esc(r.clause.heading)}</h3><p>${r.ops
          .map((o) => (o.kind === 'eq' ? esc(o.text) : o.kind === 'del' ? `<del>${esc(o.text)}</del>` : `<ins>${esc(o.text)}</ins>`))
          .join('')}</p><p class="why">${r.findings.map((f) => `• ${esc(f.title)}`).join('<br>')}</p></section>`,
    )
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:15px/1.6 Georgia,serif;max-width:760px;margin:40px auto;padding:0 16px;color:#1b1d21}del{color:#a3311f;background:#fbe9e5}ins{color:#1f6b4a;background:#e3f4ea;text-decoration:none;border-bottom:1px solid #1f6b4a}h3{font:600 14px system-ui;margin-top:28px}.why{font:13px system-ui;color:#555}.note{font:12px system-ui;color:#555;border:1px solid #ddd;padding:10px;border-radius:6px}</style></head><body><h1>${esc(title)}</h1><p class="note">${esc(disclaimer)}</p>${body}</body></html>`;
}

const xml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/**
 * WordprocessingML body with real tracked changes: deletions are <w:del>/<w:delText>, insertions are <w:ins>.
 * Word, LibreOffice and Google Docs show them as revisions that can be accepted or rejected one by one.
 * Pure string builder (unit tested); redlineDocx() zips it into a .docx.
 */
export function redlineDocumentXml(title: string, items: RedlinedClause[], disclaimer: string, date = new Date().toISOString().slice(0, 19) + 'Z', author = 'ClauseRadar'): string {
  let id = 0;
  const run = (t: string, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
  const para = (inner: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
  const rev = `w:author="${xml(author)}" w:date="${date}"`;
  const body = items
    .map((r) => {
      const ops = r.ops
        .map((o) =>
          o.kind === 'eq'
            ? run(o.text)
            : o.kind === 'del'
              ? `<w:del w:id="${++id}" ${rev}><w:r><w:delText xml:space="preserve">${xml(o.text)}</w:delText></w:r></w:del>`
              : `<w:ins w:id="${++id}" ${rev}>${run(o.text)}</w:ins>`,
        )
        .join('');
      return para(run(r.label ?? `Clause ${r.clause.id} — ${r.clause.heading}`, '<w:b/>')) + para(ops) + para(run((r.notes ?? r.findings.map((f) => f.title)).map((n) => `• ${n}`).join('  '), '<w:i/><w:sz w:val="18"/>'));
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para(run(title, '<w:b/><w:sz w:val="32"/>'))}${para(run(disclaimer, '<w:i/><w:sz w:val="18"/>'))}${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;
}

/** .docx with tracked changes. JSZip is loaded on demand so it stays out of the first-load bundle. */
export async function redlineDocx(title: string, items: RedlinedClause[], disclaimer: string, author?: string): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', redlineDocumentXml(title, items, disclaimer, undefined, author));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
