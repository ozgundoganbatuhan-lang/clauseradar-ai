import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { handleAnalyze } from '../server/analyze';

// Live call to Claude. Skipped unless LIVE=1 (costs a fraction of a cent).
test.skipIf(!process.env.LIVE)('live AI analysis of the freelance sample', async () => {
  const a = await analyze(readFileSync('samples/freelance-services.txt', 'utf8'), {
    youName: 'Contractor',
    useAi: true,
    callAi: async (req) => {
      const r = await handleAnalyze(req);
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      return r.body as never;
    },
  });
  writeFileSync('test/.live-result.json', JSON.stringify(a, null, 2));
  expect(a.meta.mode).toBe('ai');
  expect(a.findings.every((f) => f.verified)).toBe(true);
}, 120_000);
