import type { Analysis, Finding, Severity } from './types';
import { CATEGORIES } from './types';
import { prepare } from './analyze';

/**
 * Shareable report link. The whole report (contract text + findings + verdict + e-mail) is JSON, deflate-compressed
 * and base64url-encoded into the URL FRAGMENT (#r=...). Browsers never send the fragment to a server, so the contract
 * does not reach ClauseRadar's server; but anyone holding the link can read the contract.
 */
import { SHARE_PREFIX } from './share-prefix';
export { SHARE_PREFIX };
/** Longest fragment we will create. Many chat apps and e-mail clients mangle longer URLs. */
export const SHARE_MAX = 60_000;

export interface SharedDoc {
  name: string;
  sample?: boolean;
  real?: boolean;
  template?: string;
}
interface Payload {
  v: 1;
  doc: SharedDoc;
  text: string;
  you: string | null;
  findings: Finding[];
  summary: string;
  email: string;
  meta: Pick<Analysis['meta'], 'mode' | 'model' | 'offlineReason' | 'aiProposed' | 'aiVerified' | 'aiRejected' | 'explanationsKept' | 'explanationsReverted' | 'redactions' | 'partiesMasked' | 'recorded'>;
}

const b64url = (u8: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(t as unknown as TransformStream<Uint8Array, Uint8Array>);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await reader.cancel();
      throw new Error('This shared report is too large to open.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

export async function encodeShare(doc: SharedDoc, text: string, a: Analysis): Promise<{ fragment: string; size: number; tooBig: boolean }> {
  const m = a.meta;
  const p: Payload = {
    v: 1,
    doc: { name: doc.name, ...(doc.sample ? { sample: true } : {}), ...(doc.real ? { real: true } : {}), ...(doc.template ? { template: doc.template } : {}) },
    text,
    you: a.you?.name ?? null,
    findings: a.findings,
    summary: a.summary,
    email: a.negotiationEmail,
    meta: { mode: m.mode, model: m.model, offlineReason: m.offlineReason, aiProposed: m.aiProposed, aiVerified: m.aiVerified, aiRejected: m.aiRejected, explanationsKept: m.explanationsKept, explanationsReverted: m.explanationsReverted, redactions: m.redactions, partiesMasked: m.partiesMasked, recorded: m.recorded },
  };
  const z = await pipe(new TextEncoder().encode(JSON.stringify(p)), new CompressionStream('deflate-raw'));
  const fragment = SHARE_PREFIX + b64url(z);
  return { fragment, size: fragment.length, tooBig: fragment.length > SHARE_MAX };
}

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const SEV: Severity[] = ['red', 'amber', 'green'];

/** Parses an untrusted fragment. Every field is type-checked and length-capped; quotes are re-checked against the text. */
export async function decodeShare(fragment: string): Promise<{ doc: SharedDoc & { shared: true }; text: string; analysis: Analysis; quotesFound: number } | null> {
  if (!fragment.startsWith(SHARE_PREFIX) || fragment.length > SHARE_MAX * 2) return null;
  let p: Payload;
  try {
    const raw = await pipe(unb64url(fragment.slice(SHARE_PREFIX.length)), new DecompressionStream('deflate-raw'), 2_000_000);
    p = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
  if (!p || p.v !== 1 || typeof p.text !== 'string' || !Array.isArray(p.findings) || p.text.length < 50) return null;
  const { text, clauses, parties, language } = prepare(p.text);
  const ids = new Set(clauses.map((c) => c.id));
  let quotesFound = 0;
  const findings: Finding[] = p.findings.slice(0, 500).flatMap((f, i) => {
    if (!f || typeof f !== 'object' || !ids.has(String(f.clauseId)) || !SEV.includes(f.severity)) return [];
    const quote = str(f.quote, 4000);
    const verified = Boolean(quote) && clauses.some((c) => c.id === String(f.clauseId) && c.text.includes(quote));
    if (verified) quotesFound++;
    return [{
      id: `s${i + 1}`, ruleId: f.ruleId ? str(f.ruleId, 60) : undefined, source: (['rule', 'ai', 'rule+ai'] as const).includes(f.source) ? f.source : 'rule',
      clauseId: String(f.clauseId), category: CATEGORIES.includes(f.category) ? f.category : 'Other', severity: f.severity, title: str(f.title, 300), quote, explanation: str(f.explanation, 4000),
      suggestion: str(f.suggestion, 4000), confidence: Math.max(0, Math.min(1, num(f.confidence))), verified, favours: (['you', 'them', 'neutral'] as const).includes(f.favours) ? f.favours : 'neutral',
    }];
  });
  const m = p.meta ?? ({} as Payload['meta']);
  const you = parties.find((x) => x.name === p.you) ?? null;
  const analysis: Analysis = {
    clauses, parties, you, findings, summary: str(p.summary, 6000), negotiationEmail: str(p.email, 12000),
    meta: {
      mode: m.mode === 'ai' ? 'ai' : 'offline', model: m.model ? str(m.model, 60) : undefined, offlineReason: m.offlineReason ? str(m.offlineReason, 300) : undefined,
      aiProposed: num(m.aiProposed), aiVerified: num(m.aiVerified),
      aiRejected: Array.isArray(m.aiRejected) ? m.aiRejected.slice(0, 50).map((r) => ({ title: str(r?.title, 300), quote: str(r?.quote, 2000), reason: r?.reason === 'too-short' ? 'too-short' : 'not-found' })) : [],
      explanationsKept: num(m.explanationsKept),
      explanationsReverted: Array.isArray(m.explanationsReverted) ? m.explanationsReverted.slice(0, 50).map((r) => ({ title: str(r?.title, 300), clauseId: str(r?.clauseId, 20), numbers: Array.isArray(r?.numbers) ? r.numbers.filter((n) => typeof n === 'number').slice(0, 10) : [] })) : [],
      redactions: num(m.redactions), partiesMasked: num(m.partiesMasked),
      recorded: m.recorded && typeof m.recorded.at === 'string' ? { at: str(m.recorded.at, 40), label: str(m.recorded.label, 40) } : undefined,
      language: { code: language.code, name: language.name, english: language.english }, ms: 0,
    },
  };
  return { doc: { name: str(p.doc?.name, 200) || 'Shared report', sample: Boolean(p.doc?.sample), real: Boolean(p.doc?.real), template: p.doc?.template ? str(p.doc.template, 120) : undefined, shared: true }, text, analysis, quotesFound };
}
