import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AiResponse } from '../src/engine/ai-contract';
import { analyze } from '../src/engine/analyze';

/** The "recorded AI review" demo replays real cached Claude output through the normal checks. No network. */
const root = join(__dirname, '..');
const cache = JSON.parse(readFileSync(join(root, 'docs/eval/ai-responses.json'), 'utf8')) as Record<string, { at: string; model: string; response: AiResponse }>;

const cases = [
  { id: 'export', file: 'samples/export-distribution.txt', you: 'Supplier' },
  { id: 'cuad-blackbox', file: 'samples/external/cuad-blackbox-distributor.txt', you: 'Distributor' },
];

describe('recorded AI runs (replay, no API call)', () => {
  for (const c of cases) {
    it(`${c.id}: the recorded response passes the live quote check and adds findings`, async () => {
      const text = readFileSync(join(root, c.file), 'utf8');
      let calls = 0;
      const rules = await analyze(text, { youName: c.you, useAi: false });
      const a = await analyze(text, {
        youName: c.you,
        useAi: true,
        callAi: async () => {
          calls++;
          return cache[c.id].response;
        },
      });
      expect(calls).toBe(1);
      expect(a.meta.mode).toBe('ai');
      expect(a.meta.model).toBe('claude-haiku-5-5');
      expect(a.meta.aiRejected).toHaveLength(0);
      expect(a.meta.aiVerified).toBe(a.meta.aiProposed);
      expect(a.findings.length).toBeGreaterThanOrEqual(rules.findings.length);
      expect(a.you?.name).toBe(c.you);
    });
  }
  it('external AI runs: 0 of 33 recorded AI items failed the verbatim-quote check', async () => {
    const ext = [
      { id: 'cuad-datacall', file: 'samples/external/cuad-datacall-content-license.txt', you: 'Licensor' },
      { id: 'cuad-blackbox', file: 'samples/external/cuad-blackbox-distributor.txt', you: 'Distributor' },
      { id: 'cuad-xacct', file: 'samples/external/cuad-xacct-support-maintenance.txt', you: 'Licensee' },
    ];
    let proposed = 0;
    let rejected = 0;
    for (const e of ext) {
      const a = await analyze(readFileSync(join(root, e.file), 'utf8'), { youName: e.you, useAi: true, callAi: async () => cache[e.id].response });
      proposed += a.meta.aiProposed;
      rejected += a.meta.aiRejected.length;
    }
    expect(proposed).toBe(33);
    expect(rejected).toBe(0);
  });
});
