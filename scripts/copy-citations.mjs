#!/usr/bin/env node
/**
 * Copies docs/legal/citations.json (written by the legal research pass, never by the app's code) into
 * src/engine/citations.generated.json so the app can bundle it. If the file is missing, writes [] (no law lines).
 * Run by `npm run build` and `npm run dev`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'docs/legal/citations.json');
const dst = join(root, 'src/engine/citations.generated.json');
let data = [];
let patternOnly = [];
if (existsSync(src)) {
  const j = JSON.parse(readFileSync(src, 'utf8'));
  data = Array.isArray(j) ? j : Array.isArray(j.citations) ? j.citations : [];
  patternOnly = Array.isArray(j?.meta?.pattern_only_no_instrument) ? j.meta.pattern_only_no_instrument : [];
}
const next = JSON.stringify({ citations: data, patternOnly }, null, 1) + '\n';
if (!existsSync(dst) || readFileSync(dst, 'utf8') !== next) writeFileSync(dst, next);
const shown = data.filter((c) => /^(high|medium)$/i.test(String(c.confidence ?? '')) && /^https:\/\//.test(String(c.url ?? ''))).length;
console.log(`citations: ${data.length} in docs/legal/citations.json, ${shown} high/medium with an https link (the app also drops drafts, rules not in force and B2C-only notes; see src/engine/law.ts)`);
