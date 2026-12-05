import { CATEGORIES } from './types.js';
import type { Category, Severity } from './types';

/** Shared request/response contract between the browser and the /api/analyze function. */
export interface AiRequest {
  you: { name: string; side: string | null } | null;
  other: { name: string; side: string | null } | null;
  clauses: { id: string; heading: string; text: string }[]; // already redacted client-side
  ruleFindings: { id: string; clauseId: string; category: string; severity: string; title: string }[];
}

export interface AiFinding {
  ref: string; // id of the rule finding it refines, or "" for a new finding
  /** Recorded runs only (docs/eval/ai-responses.json): which rule finding `ref` meant when it was recorded, so a replay
   *  still attaches to the right finding after the rule set changed. Never sent by the model. */
  refRule?: { ruleId: string; clauseId: string };
  clauseId: string;
  category: Category;
  severity: Severity;
  favours: 'you' | 'them' | 'neutral';
  title: string;
  quote: string;
  explanation: string;
  counterProposal: string;
  confidence: number;
}

export interface AiResponse {
  model: string;
  summary: string;
  findings: AiFinding[];
  negotiationEmail: string;
}

/** JSON schema handed to Claude structured outputs (output_config.format). */
export const AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'findings', 'negotiationEmail'],
  properties: {
    summary: { type: 'string' },
    negotiationEmail: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ref', 'clauseId', 'category', 'severity', 'favours', 'title', 'quote', 'explanation', 'counterProposal', 'confidence'],
        properties: {
          ref: { type: 'string' },
          clauseId: { type: 'string' },
          category: { type: 'string', enum: [...CATEGORIES] },
          severity: { type: 'string', enum: ['red', 'amber', 'green'] },
          favours: { type: 'string', enum: ['you', 'them', 'neutral'] },
          title: { type: 'string' },
          quote: { type: 'string' },
          explanation: { type: 'string' },
          counterProposal: { type: 'string' },
          confidence: { type: 'number' },
        },
      },
    },
  },
} as const;

/**
 * "Compare versions" request: only the changed clauses (already redacted client-side) plus the rule engine's
 * verdict and risk deltas. The AI explains the deltas; it cannot change them.
 */
export interface CompareAiRequest {
  mode: 'compare';
  you: { name: string; side: string | null } | null;
  other: { name: string; side: string | null } | null;
  changes: { id: string; clauseId: string; heading: string; before: string; after: string; verdict: string; deltas: string[] }[];
}

export interface CompareAiResponse {
  model: string;
  explanations: { id: string; quote: string; explanation: string }[];
}

export const COMPARE_AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['explanations'],
  properties: {
    explanations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'quote', 'explanation'],
        properties: {
          id: { type: 'string' },
          quote: { type: 'string' },
          explanation: { type: 'string' },
        },
      },
    },
  },
} as const;
