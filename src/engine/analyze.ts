import type { AiRequest, AiResponse } from './ai-contract';
import { offlineEmail, offlineSummary } from './letter';
import { detectLanguage, languageWarning } from './language';
import { detectPartyNames, redact, restore } from './redact';
import { makeContext, runRules } from './rules';
import { detectParties, normaliseText, segment } from './segment';
import type { Analysis, Finding, Party, RejectedClaim } from './types';
import { locateQuote, quoteLongEnough, unsupportedNumbers } from './verify';

export interface AnalyzeOptions {
  youName?: string | null;
  useAi: boolean;
  /** Injected so tests can stub the network. Returns null when AI is unavailable. */
  callAi?: (req: AiRequest) => Promise<AiResponse>;
  /** One-click demo only: push one fabricated claim through the real quote check and report the outcome. */
  guardDemo?: boolean;
}

/**
 * A deliberately fabricated claim used by the one-click demo. The sentence is NOT in any sample contract.
 * It goes through the same mergeAi/locateQuote path as a real AI finding, so the Trust panel shows a real rejection.
 */
export const GUARD_DEMO_CLAIM: AiResponse['findings'][number] = {
  ref: '',
  clauseId: '7.2',
  category: 'Liability',
  severity: 'red',
  favours: 'them',
  title: 'Fabricated claim (injected by the demo)',
  quote: 'The Supplier waives all rights to payment if any shipment is delayed by more than one day.',
  explanation: 'This sentence was invented for the demo and does not appear in the contract.',
  counterProposal: '',
  confidence: 0.95,
};

export function prepare(raw: string) {
  const text = normaliseText(raw);
  const clauses = segment(text);
  const parties = detectParties(text);
  return { text, clauses, parties, language: detectLanguage(text) };
}

const SEV_RANK = { green: 0, amber: 1, red: 2 } as const;

/** Merge verified AI findings into the deterministic findings. Pure function (unit tested). */
export function mergeAi(base: Finding[], ai: AiResponse, clauses: Analysis['clauses'], map: Record<string, string>) {
  const findings = base.map((f) => ({ ...f }));
  const contractText = clauses.map((c) => c.text).join('\n');
  const rejected: RejectedClaim[] = [];
  const reverted: { title: string; clauseId: string; numbers: number[] }[] = [];
  let explanationsKept = 0;
  let verified = 0;
  let n = 0;
  for (const a of ai.findings) {
    const suggestion = restore(a.counterProposal ?? '', map).trim();
    const explanation = restore(a.explanation ?? '', map).trim();
    // Recorded runs carry the rule id they refined, so they still attach correctly after the rule set changed;
    // an item whose rule no longer fires on that clause is skipped (it has no quote of its own to check).
    const ref = a.refRule
      ? findings.find((f) => f.ruleId === a.refRule!.ruleId && f.clauseId === a.refRule!.clauseId)
      : a.ref
        ? findings.find((f) => f.id === a.ref)
        : undefined;
    if (a.refRule && !ref) continue;
    if (ref) {
      verified++;
      ref.source = 'rule+ai';
      if (explanation) {
        // Rule findings carry no AI quote, so check the explanation instead: a number that is neither anywhere in
        // the contract (e.g. the contract value from another clause is fine) nor in the rule's own explanation
        // means the AI text is not used.
        const bad = unsupportedNumbers(explanation, contractText, ref.explanation, ref.clauseId);
        if (bad.length) reverted.push({ title: ref.title, clauseId: ref.clauseId, numbers: bad });
        else {
          ref.explanation = explanation;
          explanationsKept++;
        }
      }
      if (suggestion && ref.severity !== 'green') ref.suggestion = suggestion;
      ref.confidence = Math.max(ref.confidence, Math.min(1, a.confidence || 0));
      continue;
    }
    const quote = restore(a.quote ?? '', map);
    const loc = locateQuote(quote, clauses, a.clauseId);
    if (!loc) {
      rejected.push({ title: a.title, quote, reason: quoteLongEnough(quote) ? 'not-found' : 'too-short' });
      continue;
    }
    verified++;
    const dup = findings.find((f) => f.clauseId === loc.clauseId && f.category === a.category);
    if (dup) {
      dup.source = 'rule+ai';
      if (SEV_RANK[a.severity] > SEV_RANK[dup.severity] && dup.favours !== 'you') dup.severity = a.severity;
      if (!dup.explanation.includes(explanation)) dup.explanation = `${dup.explanation} ${explanation}`.trim();
      if (suggestion && !dup.suggestion && dup.severity !== 'green') dup.suggestion = suggestion;
      continue;
    }
    findings.push({
      id: `ai${++n}`,
      source: 'ai',
      clauseId: loc.clauseId,
      category: a.category,
      severity: a.severity,
      title: a.title,
      quote: loc.exact,
      explanation,
      suggestion: a.severity === 'green' ? '' : suggestion,
      confidence: Math.max(0, Math.min(1, a.confidence || 0.5)),
      verified: true,
      favours: a.favours ?? 'neutral',
    });
  }
  return { findings, rejected, verified, explanationsKept, reverted };
}

export async function analyze(raw: string, opts: AnalyzeOptions): Promise<Analysis> {
  const t0 = performance.now();
  const { text, clauses, parties } = prepare(raw);
  const language = detectLanguage(text);
  const you: Party | null = parties.find((p) => p.name === opts.youName) ?? null;
  const ctx = makeContext(parties, you);
  const base = runRules(clauses, ctx);

  const result: Analysis = {
    clauses,
    parties,
    you,
    findings: base,
    summary: offlineSummary(base),
    negotiationEmail: offlineEmail(base, you, ctx.other),
    meta: {
      mode: 'offline', aiProposed: 0, aiVerified: 0, aiRejected: [], explanationsKept: 0, explanationsReverted: [], redactions: 0, partiesMasked: 0, ms: 0,
      language: { code: language.code, name: language.name, english: language.english },
      languageWarning: languageWarning(language) ?? undefined,
    },
  };

  if (opts.guardDemo) {
    const probe = mergeAi(base, { model: 'demo', summary: '', negotiationEmail: '', findings: [GUARD_DEMO_CLAIM] }, clauses, {});
    const hit = probe.rejected[0];
    result.meta.guardDemo = {
      title: GUARD_DEMO_CLAIM.title,
      quote: GUARD_DEMO_CLAIM.quote,
      rejected: Boolean(hit),
      reason: hit ? (hit.reason === 'too-short' ? 'quote too short to be specific' : 'quote not found in the contract') : 'unexpectedly accepted',
    };
  }

  if (opts.useAi && opts.callAi) {
    const map: Record<string, string> = {};
    let redactions = 0;
    const partyNames = detectPartyNames(text);
    const redacted = clauses.map((c) => {
      const r = redact(c.text, map, partyNames);
      redactions += r.count;
      return { id: c.id, heading: c.heading, text: r.text };
    });
    // Redact rule-finding titles too (they never contain identifiers, but be safe).
    const req: AiRequest = {
      you: you ? { name: you.name, side: you.side } : null,
      other: ctx.other ? { name: ctx.other.name, side: ctx.other.side } : null,
      clauses: redacted,
      ruleFindings: base.map((f) => ({ id: f.id, clauseId: f.clauseId, category: f.category, severity: f.severity, title: f.title })),
    };
    result.meta.redactions = redactions;
    result.meta.partiesMasked = Object.keys(map).filter((k) => /^\[PARTY_[A-H]\]$/.test(k)).length;
    try {
      const ai = await opts.callAi(req);
      const merged = mergeAi(base, ai, clauses, map);
      result.findings = merged.findings;
      result.summary = restore(ai.summary, map) || offlineSummary(merged.findings);
      result.negotiationEmail = restore(ai.negotiationEmail, map) || offlineEmail(merged.findings, you, ctx.other);
      result.meta = { ...result.meta, mode: 'ai', model: ai.model, aiProposed: ai.findings.length, aiVerified: merged.verified, aiRejected: merged.rejected, explanationsKept: merged.explanationsKept, explanationsReverted: merged.reverted };
    } catch (e) {
      result.meta.offlineReason = e instanceof Error ? e.message : String(e);
    }
  } else if (!opts.useAi) {
    result.meta.offlineReason = 'AI switched off — nothing left your browser.';
  }

  const rank = (f: Finding) => SEV_RANK[f.severity];
  result.findings.sort((a, b) => rank(b) - rank(a) || clauseOrder(a.clauseId) - clauseOrder(b.clauseId));
  result.meta.ms = Math.round(performance.now() - t0);
  return result;
}

const clauseOrder = (id: string) => id.split('.').reduce((acc, n, i) => acc + Number(n.replace(/\D/g, '') || 0) / Math.pow(100, i), 0);
