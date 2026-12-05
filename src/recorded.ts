import type { AiResponse } from './engine/ai-contract';
import cuadBlackboxTxt from '../samples/external/cuad-blackbox-distributor.txt?raw';

/**
 * Recorded AI runs: real Claude responses captured by `node scripts/eval.mjs --ai` / `--ai-external`
 * and stored in docs/eval/ai-responses.json. Replaying one makes NO network call. The stored response is fed
 * into the same analyze() → mergeAi() → quote/number checks as a live response, so everything the Trust panel
 * shows is computed now, from the real recorded output.
 */
export interface RecordedRun {
  at: string;
  model: string;
  response: AiResponse;
}

/** A real third-party contract (CUAD v1, CC BY 4.0), shown unmodified. See samples/EXTERNAL_SOURCES.md. */
export const CUAD_SAMPLE = {
  id: 'cuad-blackbox',
  title: 'Distributor agreement (real, CUAD v1)',
  who: 'US company → distributor · public SEC filing',
  blurb: 'Exclusive territory, indemnities, transport risk. Reviewed as the Distributor.',
  you: 'Distributor',
  text: cuadBlackboxTxt,
  source: 'CUAD v1 (The Atticus Project), CC BY 4.0 · unmodified',
};

/** Loaded lazily so the main bundle does not carry the recorded responses. */
export async function loadRecorded(id: string): Promise<RecordedRun> {
  const all = (await import('../docs/eval/ai-responses.json')).default as unknown as Record<string, RecordedRun>;
  const run = all[id];
  if (!run) throw new Error(`No recorded AI run for "${id}".`);
  return run;
}

/** "4 Dec 2026, 04:08 UTC" — fixed format so the label never depends on the viewer's locale. */
export function recordedLabel(at: string): string {
  const d = new Date(at);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${mon} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}
