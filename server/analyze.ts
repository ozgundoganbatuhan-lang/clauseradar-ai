import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AI_SCHEMA, COMPARE_AI_SCHEMA, type AiRequest, type AiResponse, type CompareAiRequest, type CompareAiResponse } from '../src/engine/ai-contract.js';
import { reserveDailyAiCall } from './aiBudget.js';

export const MODEL = process.env.CLAUSERADAR_MODEL || 'claude-haiku-5-5';
const MAX_CHARS = 120_000;

/** Server-side only. The key never reaches the browser bundle. */
export function resolveKey(): string | null {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  const file = process.env.ANTHROPIC_API_KEY_FILE || join(homedir(), '.config', 'anthropic', 'key');
  try {
    if (existsSync(file)) return readFileSync(file, 'utf8').trim() || null;
  } catch {
    /* fall through */
  }
  return null;
}

export const SYSTEM_PROMPT = `You are ClauseRadar, a contract-risk analyst that helps small businesses, exporters, freelancers and student founders understand a contract BEFORE they sign it. You are not a lawyer and you do not give legal advice; you flag risks and draft negotiation language for a human to review.

You receive:
- "you": the party the user is (may be null),
- "clauses": the contract split into numbered clauses (identifiers and party names were replaced with placeholders like [EMAIL_1] or [PARTY_A] - keep placeholders unchanged, including inside quotes),
- "ruleFindings": risks already flagged by a deterministic rule engine.

Your tasks:
1. For EACH rule finding, return one item with "ref" set to its id: a sharper plain-English explanation (2-3 sentences, concrete consequences for "you"; use ONLY numbers that appear in the contract - do not calculate or introduce new figures, because explanations containing other numbers are discarded) and a counterProposal (replacement wording for the risky sentence, balanced and realistic so the other side could accept it; empty string for green findings). Copy the rule finding's clauseId, category and severity, and set quote to "".
2. Find ADDITIONAL risks the rules missed (hidden penalties, FX/currency exposure, IP or liability traps, one-sided obligations, vague acceptance criteria, missing protections). Return them with "ref": "" and a "quote" that is copied CHARACTER-FOR-CHARACTER from the clause text (one full sentence or a contiguous part of one, at least 25 characters and 4 words). Never paraphrase a quote. Findings whose quote does not appear verbatim in the contract are automatically discarded. Do not repeat a risk that is already covered by a rule finding on the same clause.
3. "summary": at most 55 words: a one-sentence verdict for "you", then the top 3 fixes as a short list in one sentence.
4. "negotiationEmail": a short, polite, firm email from "you" to the other party proposing the most important changes (max 6 points, reference clause numbers). No legal threats. Sign off with "Kind regards," and no name.

Severity: red = could cause a serious financial loss or loss of rights; amber = unfavourable or unclear, worth negotiating; green = balanced or protective.
"favours": whether the clause favours "you", "them" (the other party) or is "neutral".
confidence: 0.0-1.0, your confidence that the issue is real.
Be precise, concise and practical. Write in English.`;

/** "Compare versions": the AI only explains changes the rule engine already classified. */
export const COMPARE_SYSTEM_PROMPT = `You are ClauseRadar, a contract-risk analyst. You are not a lawyer and you do not give legal advice.

You receive the clauses that CHANGED between two versions of the same contract: "before" (the earlier version; empty for a new clause) and "after" (the revised draft; empty for a deleted clause). Identifiers and party names were replaced with placeholders like [EMAIL_1] or [PARTY_A] - keep placeholders unchanged, including inside quotes. A deterministic rule engine has already decided, for each change, a "verdict" from the point of view of "you" (worse / better / neutral) and a list of "deltas". You cannot change the verdict or the deltas.

For EACH change return one item:
- "id": the change id, copied.
- "explanation": 1-2 plain-English sentences on what the change means in practice for "you" (if "you" is null, for the party that carries the burden). Use ONLY numbers that appear in "before", "after" or "deltas" - do not calculate or introduce new figures, because explanations containing other numbers are discarded. Do not contradict the verdict. If the rules found no delta, describe what the wording change does and what to check.
- "quote": the part of the "after" text that carries the change, copied CHARACTER-FOR-CHARACTER (a contiguous part of one sentence, at least 25 characters and 4 words). For a deleted clause quote from "before". Never paraphrase a quote; explanations whose quote does not appear verbatim are discarded.

Be precise, concise and practical. Write in English.`;

export type HandlerResult = { status: number; body: unknown };

export function health(): HandlerResult {
  return { status: 200, body: { ai: Boolean(resolveKey()), model: MODEL } };
}

export function validate(body: unknown): AiRequest | string {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object.';
  const b = body as AiRequest;
  if (!Array.isArray(b.clauses) || b.clauses.length === 0) return 'clauses[] is required.';
  if (b.clauses.length > 400) return 'Too many clauses.';
  const size = JSON.stringify(b.clauses).length;
  if (size > MAX_CHARS) return `Contract too long for the demo (${size} chars, max ${MAX_CHARS}).`;
  if (!Array.isArray(b.ruleFindings)) return 'ruleFindings[] is required.';
  return b;
}

export function validateCompare(body: unknown): CompareAiRequest | string {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object.';
  const b = body as CompareAiRequest;
  if (!Array.isArray(b.changes) || b.changes.length === 0) return 'changes[] is required.';
  if (b.changes.length > 400) return 'Too many changes.';
  if (b.changes.some((c) => !c || typeof c.id !== 'string' || typeof c.before !== 'string' || typeof c.after !== 'string' || !Array.isArray(c.deltas))) return 'Each change needs id, before, after and deltas[].';
  const size = JSON.stringify(b.changes).length;
  if (size > MAX_CHARS) return `Comparison too long for the demo (${size} chars, max ${MAX_CHARS}).`;
  return b;
}

const isCompare = (body: unknown) => Boolean(body) && typeof body === 'object' && (body as { mode?: unknown }).mode === 'compare';

// Best-effort abuse guard for a public demo: N AI scans per IP per window (per warm instance).
const hits = new Map<string, number[]>();
export const ipLimit = () => Number(process.env.CLAUSERADAR_RATE_LIMIT || 8);
export function rateLimited(ip: string, limit = ipLimit(), windowMs = 10 * 60_000): boolean {
  if (ip === 'local') return false;
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
}

export async function handleAnalyze(body: unknown, client?: Pick<Anthropic, 'messages'>, ip = 'local'): Promise<HandlerResult> {
  if (!client && rateLimited(ip))
    return { status: 429, body: { error: `Per-visitor limit reached (${ipLimit()} AI scans per 10 minutes) — showing offline rules. Try again in a few minutes.`, limit: 'ip' } };
  const compare = isCompare(body);
  const req = compare ? validateCompare(body) : validate(body);
  if (typeof req === 'string') return { status: 400, body: { error: req } };
  const key = resolveKey();
  if (!client && !key) return { status: 503, body: { error: 'AI is not configured on this server (no ANTHROPIC_API_KEY). Running offline rules only.' } };
  // Global daily cost cap (see server/aiBudget.ts). Checked last, so only real AI calls use a slot.
  const budget = await reserveDailyAiCall('clauseradar');
  if (!budget.ok) return { status: 429, body: { error: `${budget.reason} Showing offline rules.`, limit: 'daily' } };
  const anthropic = client ?? new Anthropic({ apiKey: key!, maxRetries: 1, timeout: 60_000 });

  const payload =
    'changes' in req
      ? {
          you: req.you ?? null,
          other: req.other ?? null,
          changes: req.changes.map((c) => ({ id: String(c.id), clauseId: String(c.clauseId ?? ''), heading: String(c.heading ?? ''), before: String(c.before), after: String(c.after), verdict: String(c.verdict ?? ''), deltas: c.deltas.map(String) })),
        }
      : {
          you: req.you,
          other: req.other,
          clauses: req.clauses.map((c) => ({ id: String(c.id), heading: String(c.heading ?? ''), text: String(c.text) })),
          ruleFindings: req.ruleFindings,
        };

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: compare ? COMPARE_SYSTEM_PROMPT : SYSTEM_PROMPT,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: (compare ? COMPARE_AI_SCHEMA : AI_SCHEMA) as unknown as Record<string, unknown> } },
      messages: [{ role: 'user', content: compare ? `Explain these changes between two versions of a contract.\n\n<changes_json>\n${JSON.stringify(payload)}\n</changes_json>` : `Analyse this contract.\n\n<contract_json>\n${JSON.stringify(payload)}\n</contract_json>` }],
    } as Anthropic.MessageCreateParamsNonStreaming);

    if (response.stop_reason === 'refusal') return { status: 502, body: { error: 'The model declined this request. Offline rules are shown instead.' } };
    if (response.stop_reason === 'max_tokens') return { status: 502, body: { error: 'AI response was cut off. Offline rules are shown instead.' } };
    const text = response.content.find((b) => b.type === 'text');
    if (!text || text.type !== 'text') return { status: 502, body: { error: 'Empty AI response.' } };
    const parsed = JSON.parse(text.text) as Omit<AiResponse, 'model'> | Omit<CompareAiResponse, 'model'>;
    const out = { model: response.model ?? MODEL, ...parsed };
    return { status: 200, body: out };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { status: 503, body: { error: 'AI key rejected. Running offline rules only.' } };
    if (e instanceof Anthropic.RateLimitError) return { status: 503, body: { error: 'AI rate-limited. Running offline rules only.' } };
    if (e instanceof Anthropic.APIConnectionError) return { status: 503, body: { error: 'AI unreachable (network). Running offline rules only.' } };
    if (e instanceof Anthropic.APIError) return { status: 502, body: { error: `AI error ${e.status ?? ''}`.trim() } };
    if (e instanceof SyntaxError) return { status: 502, body: { error: 'AI returned malformed JSON.' } };
    return { status: 500, body: { error: 'Unexpected server error.' } };
  }
}
