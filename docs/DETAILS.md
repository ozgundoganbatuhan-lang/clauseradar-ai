# ClauseRadar AI: full details

Long-form reference moved out of the README: every feature, all commands, architecture, cost shield, the full evaluation summary and the exact limits of the quote check. Start with the [README](../README.md).

## What it does

| | |
|---|---|
| **Perspective-aware radar** | Pick which party you are (Supplier, Distributor, Customer, Contractor…). The same liability cap is red for one side and "in your favour" for the other. |
| **36 deterministic rules** | Numeric thresholds: penalty rate per day, how many days until the penalty eats the whole order, payment days, monthly interest compounding, auto-renewal windows, post-term non-competes, liability caps and exclusions, termination for convenience, exclusivity, IP assignment, change of control, minimum commitments and more. They run fully offline and were measured on 40 held-out real contracts (see [Evaluation](#evaluation)). |
| **Market check (CUAD precedent)** | Each flag is compared with 510 real commercial contracts (CUAD v1, expert-annotated, public SEC filings): "97 CUAD contracts state a notice period to stop a renewal; this one (180 days) is longer than in 74% of them (median 90 days)", or, where no number applies, how common the clause type is ("61 of 510 CUAD contracts (12%) contain a liquidated-damages clause"). The numbers are parsed from CUAD's expert-highlighted text with the rule engine's own parsers (`scripts/build-precedents.mjs`), every sentence shows its sample size, and series with fewer than 50 contracts are not quoted. It says what is common in that dataset (US public-company contracts), not what is fair or legal for you. Offline, no AI. |
| **Scans and photos (OCR)** | Image-only PDFs and photos are read with tesseract.js **in the browser**. The engine, the WebAssembly core and the English model are served from our own origin (`public/ocr/`, copied by `scripts/copy-ocr.mjs`), so the image is never uploaded and no CDN is contacted. The setup screen says the text came from OCR, shows the mean confidence and asks you to check numbers against the original. Up to 12 pages. |
| **Claude review** | Claude Haiku 5.5 explains each risk in plain English, finds risks the rules missed and drafts balanced replacement wording. It returns JSON through structured outputs. |
| **Quote check** | Every new AI finding has to quote the contract word for word (at least 25 characters and 4 words), so a finding with an invented quote never reaches the list. The check proves the quote exists, not that the explanation is right. Findings whose quote is not in the contract are counted and listed in the Trust panel. AI cannot downgrade a rule's severity. |
| **Explanation check** | When AI rewrites the explanation of a rule finding, every number in it must appear in the contract or in the rule's own calculation. If not, the rule's explanation is kept, and the Trust panel shows "explanations kept / reverted". |
| **Privacy by default** | Files are parsed in the browser. Before the AI call, e-mail addresses, phone numbers (international format plus common Turkish and US local formats), IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders; other names and addresses are not. Placeholders are restored only on your device. You can switch AI off and nothing leaves your machine. |
| **Language guard** | English only. A contract in another language gets a clear warning on the setup and results screens instead of a silent, falsely reassuring empty result. |
| **Compare versions** | Upload two versions of the same contract (or press **Compare with revised draft** for a fictional v2 of the export sample). Clauses are aligned by number and heading, with a wording-similarity fallback for renumbered clauses. Each changed clause gets a side-by-side word diff, the rule engine runs on both versions and reports risk deltas ("new red flag", "risk removed", "payment term shortened from 120 days to 90 days"), and every change gets a verdict from your side: better, worse or neutral. A summary line ("Their revision made 7 changes: 3 worse for you…; risk index 92 → 94"), and the change list goes into the e-mail draft and a tracked-changes `.docx`. Fully offline; AI is optional and only explains the deltas, with the same masking, quote check and number check, and it cannot change a verdict. |
| **Redline + e-mail** | A word-level redline that you can download as a `.docx` with real tracked changes (accept or reject each one in Word, LibreOffice or Google Docs) or as HTML, plus an editable negotiation e-mail. |
| **FX stress test** | Detects the contract value and shows the margin at risk for an adverse currency move. |
| **Clause spotter** | 11 more CUAD clause types (anti-assignment, licence grant, audit rights, insurance, warranty period, post-termination duties, ROFR/ROFO/ROFN, no-solicit of staff, joint IP, source-code escrow, non-disparagement) as review points in the **Coverage** tab, each with its held-out CUAD test score; weak ones are labelled "low confidence". Volume restriction and third-party beneficiary were written, tested and dropped. Spots never change the risk index (`src/engine/spotter.ts`, `src/engine/spot-eval.ts`). |
| **Relevant law to check** | Under each finding and review point: EU / US / German / UK / international provisions from `docs/legal/citations.json` (a separate legal-research mapping; copied at build time by `scripts/copy-citations.mjs`). The app only filters and routes: high/medium confidence with an https link, drafts / not-in-force / B2C-only entries excluded, filtered to the governing law the contract names (none → EU/US/international with a "depends on governing law" note; UK → CISG and UCTA s. 26 caveat; a CISG exclusion in the contract hides CISG entries). Each shows scope, official link and check date; medium entries carry a "verify" badge. Patterns with no general statute say "contract pattern — no statute mapped" (`src/engine/law.ts`). |
| **Coverage map** | Per contract: topics checked and found, checked and not found (with basis: CUAD-measured, rule only, spotter, low confidence, experimental), 13 blind spots with the clauses that seem to touch on them, and the schedules / exhibits the text refers to (`src/engine/coverage.ts`). |
| **Tax checks (experimental)** | Withholding tax / gross-up, VAT allocation, tax indemnity, price inclusive / exclusive of tax (and conflicting statements). Not evaluated: CUAD has no tax labels; synthetic unit tests only (`src/engine/tax.ts`). |
| **Graceful degradation** | No key, rate limit, timeout, refusal or malformed output: the app falls back to the rule engine and says why. |

## Run it locally (one command)

Fastest look: open the app and press **Load realistic sample**. It runs the fictional export contract through the offline rule engine and shows full results in about a second, with no upload and no AI call.

To see the AI layer without a key or any spend, press **Same sample with a recorded Claude review**, or the **Real contract · CUAD** card. Both replay a real Claude Haiku 5.5 response recorded on 4 Dec 2026 (`docs/eval/ai-responses.json`, the same runs used in [EVAL.md](EVAL.md)) through the same redaction → merge → quote check → number check path as a live call. The results are labelled "Recorded AI run" with the recording date, and no request is sent to `/api/analyze`. The CUAD card is an unmodified distributor agreement from the CUAD v1 dataset (CC BY 4.0, originally a public SEC filing).

Requires Node 20+.

```bash
npm install
npm run dev          # http://localhost:5173 (UI + /api/analyze in one process)
```

AI is optional. To turn it on, set `ANTHROPIC_API_KEY`, or put the key in `~/.config/anthropic/key` or the file named by `ANTHROPIC_API_KEY_FILE`. The key is read **server-side only**. It is never bundled into the browser code. Without a key, the status pill shows "Offline rules engine" and everything else still works.

To compare versions, press **Compare with revised draft** on the landing page (fictional, offline, no AI call), or upload an original and a revised file in the compare card.

Production build + local preview (the same API middleware runs): `npm start`.

## Tests

```bash
npm test             # 147 unit tests (Vitest; plus 1 live-API test that is skipped unless LIVE=1): rules, version alignment + compare diff/verdicts, perspective, quote check, explanation check, redaction + party masking, language guard, redline + docx tracked changes, scoring, FX, API handler, cost cap, recorded-run replay (0 of 33 external AI items fail the quote check), real-world rule phrasings, long-clause segmentation, CUAD market check
npm run e2e          # Playwright (41 tests): on-device OCR of a photo and of an image-only PDF (no request leaves the origin), market check on the demo, one-click demo (scan screen never claims an AI call), recorded Claude review + real CUAD contract with zero API calls, compare-versions flow (demo, upload, .docx/e-mail export, AI explanation checks, AI failure, 375 px) + quote-check demo, offline flow, AI flow with an invented quote, reverted AI explanation, party masking, AI failure fallback, cost cap, PDF + DOCX upload, file errors, non-English warning, 375 px mobile + keyboard
npm run eval:cuad    # rules only, 80 real CUAD contracts, CUAD expert labels: dev split (40); `-- --split test` runs the held-out 40 and appends to docs/eval/cuad-test-runs.jsonl
node scripts/eval.mjs # precision / recall, external set (3 real CUAD contracts) and own set (3 samples) reported separately; cached AI responses, --ai / --ai-external make 3 live calls each
npm run screenshots  # regenerates docs/screenshots (offline/deterministic, no AI call)
node scripts/judge-check.mjs <url>  # runs the README 60-second test on a running site (38 checks; every AI POST aborted)
npm run test:live    # optional: one real Claude Haiku 5.5 call on the freelance sample (fractions of a cent)
npm run samples      # regenerate samples/*.pdf and *.docx from the .txt sources
```

## Architecture

![Architecture](architecture.png)

Diagram: [docs/architecture.svg](architecture.svg) (vector) · [docs/architecture.png](architecture.png) (PNG). The mermaid version below is the same flow.

```mermaid
flowchart LR
  A[PDF / DOCX / TXT / scan] -->|pdf.js · mammoth · tesseract.js OCR, in browser| B[Clause segmenter]
  B --> C[Party detection + 'which side are you?']
  C --> D[Rule engine · 36 checks]
  D --> E{AI on?}
  E -- no --> H[Merge + score]
  E -- yes --> F[Redact identifiers] --> G["/api/analyze → Claude Haiku 5.5 (structured JSON)"]
  G --> V[Quote check: verbatim match or discard · explanation number check]
  V --> H
  H --> M[Market check vs 510 CUAD contracts]
  M --> R[Radar UI · Redline · E-mail · FX stress test]
```

- `src/engine/`: pure TypeScript, no DOM. Covers segmentation, rules, redaction and party masking, quote and explanation checks, the language guard, merge, diff/redline, scoring and FX.
- `server/analyze.ts`: the single server-side handler (key handling, validation, per-IP limit, daily cost cap, Claude call, error mapping).
- `api/analyze.ts`: a Vercel Function wrapper around that handler. `vite.config.ts` mounts the same handler for `dev` and `preview`.

## Deploying

Live at https://clauseradar-ai.vercel.app (Vercel). The app is a static Vite build plus one serverless function, so it fits a free host. Exact commands: [DEPLOY.md](../DEPLOY.md).

- **Vercel:** import the repo (framework preset *Vite*) and add `ANTHROPIC_API_KEY` as an environment variable. `api/analyze.ts` deploys automatically. Also set a spend limit in the Anthropic Console.
- **Static only** (GitHub Pages / Netlify, no function): `npm run build` and serve `dist/`. The app detects that `/api/analyze` is missing and runs in offline mode.

### Cost shield

Two limits sit in front of every Anthropic call (`server/analyze.ts`, `server/aiBudget.ts`). When either one trips, the server answers 429 with a reason, the browser runs the deterministic offline rule engine, and the reason is printed in the *Offline mode* note next to the results.

| Limit | Default | Env var |
|---|---|---|
| Per IP | 8 AI scans per 10 minutes | `CLAUSERADAR_RATE_LIMIT` |
| Global, all visitors | 40 Anthropic calls per UTC day (`0` = AI off) | `AI_DAILY_CAP` |

A slot is reserved before the call, so failed calls count too, and invalid requests never use one. **Honest limits:** Vercel functions share no memory. Without an external store, each warm instance keeps its own counter, so the daily cap is best-effort: the worst case is roughly 40 × the number of instances alive that day, and a cold start resets that instance's count. To make the cap truly global, connect an Upstash Redis / Vercel KV store. When `KV_REST_API_URL` + `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) are set, the counter lives there (atomic `INCR`). Any other store can be plugged in with `setCounterStore()`. If the store is down, the call is still counted in memory. The per-IP limit is always per instance. The Anthropic Console spend limit stays the hard backstop.

## Evaluation

Full tables, protocol and every miss: [EVAL.md](EVAL.md). Three sets, reported separately.

**1. CUAD-80: the rule engine on 80 real contracts, scored against CUAD's own expert labels (headline).** 80 commercial contracts from CUAD v1 (The Atticus Project, CC BY 4.0; public SEC filings), chosen by fixed criteria and split **by contract** into 40 dev and 40 test. The labels are every span CUAD's expert annotators highlighted in 14 risk-relevant categories (liability caps, uncapped liability, liquidated damages, termination for convenience, renewal, non-compete, exclusivity, IP assignment, change of control, minimum commitment and others), not labels we wrote. On 5 Dec the rules and the segmenter were rewritten looking only at dev errors; the test split was run before and after, and every test run is logged in `docs/eval/cuad-test-runs.jsonl`.

| Rules only, span level | Dev (40 contracts, 225 spans) | **Test, held out (40 contracts, 186 spans)** |
|---|---|---|
| Before (4 Dec rules): recall / precision | 10.7% / 30.9% | **5.4% / 11.1%** |
| After (5 Dec rules): recall / precision | 64.0% / 69.3% | **51.6% / 49.1%** |

So on unseen real contracts the offline rules now surface about half of the expert-highlighted risk clauses, up from one in twenty. Precision is strict: a flag on a topic CUAD does not annotate (indemnities, payment terms, FX, data use) counts as wrong even when it is a fair flag. The dev/test gap (64% vs 52%) is the overfitting the split is there to expose. The engine runs side-neutral in this metric, so it measures whether a risk is surfaced, not whether it is attributed to the right party.

**2. Three hand-labelled real contracts (the 4 Dec set, n = 3, 19 clauses labelled by us, adverse to one side).** This is the only set with an AI number, and the AI number is from 4 Dec: **no paid API call was made for this update.**

| Mode | Labelled clauses found | Precision | Recall |
|---|---|---|---|
| Rules only, 4 Dec rules | 2 / 19 | 50% | 11% |
| Rules + Claude Haiku 5.5, one live run per contract (4 Dec) | 11 / 19 | 52% | 58% |
| Rules only, 5 Dec rules (not blind: these contracts had been read) | 8 / 19 | 67% | 42% |
| 5 Dec rules + the recorded 4 Dec Claude output, replayed (no new call) | 14 / 19 | 54% | 74% |

In the 4 Dec runs 0 of 33 AI items failed the verbatim-quote check and the explanation check reverted 1. The replay row is not a fresh AI run: Claude answered with the 4 Dec rule list in its prompt.

**3. Own set: the three fictional samples (regression check only).** Rules only, 5 Dec: 40 of 41 labelled clauses, precision 95% (the new exclusivity rule flags the export sample's §1.1 exclusive appointment, which the original labels call acceptable; we left the frozen labels alone). Rules + recorded AI: 41 / 41, precision 93%. The samples, the labels and the rules share an author, so this says little about contracts in the wild.

**4. Clause spotter (6 Dec): 13 more CUAD categories, same 80 contracts and split, one test run.** Dev 76.3% recall / 73.1% precision; held-out test **54.6% / 59.1%** (strict, same category). Five categories measured, six shipped as "low confidence", two dropped. Per-category table: [EVAL.md](EVAL.md).

**OCR check.** A two-page synthetic scan of the export sample (rendered text with blur, noise and a slight rotation, `scripts/make-scans.py`) read with the same tesseract.js build at 94–95% confidence gives the same 18 findings as the text version. Real phone photos of real paper will do worse.

## Limits of the quote check

The quote check is a narrow guarantee. It is worth knowing exactly what it covers.

- **What it proves:** the quoted words are in the contract (ignoring case, whitespace and quote-mark style), in the clause the finding points to or in another clause, in which case the finding is moved there.
- **What it does not prove:** that the explanation, the severity or the counter-proposal is right. An AI finding can quote a real sentence and still misread it.
- **Short quotes are refused.** A quote needs at least 25 characters and 4 words. Shorter fragments ("shall not exceed") match too easily to mean anything.
- **Paraphrases are dropped, even when the point is valid.** If the model rewrites the sentence instead of copying it, the finding is discarded and listed in the Trust panel. That costs some recall.
- **Rule findings have no AI quote to check.** Their quote comes from the rule engine. For the AI's rewrite of their explanation there is a weaker check: every number in it must appear in the contract or in the rule's own calculation, otherwise the rule's explanation is kept. Number words ("three months") and reasoning without numbers are not checked.
- **Extraction errors pass through.** If a PDF is extracted badly, a quote can match the bad text.
- **The one-click demo shows the check on a made-up claim.** The demo injects one fabricated sentence, labelled as a demo, and runs it through the same code path; it is not an AI output.

## Responsible AI notes and limitations

- ClauseRadar is a screening tool, not a lawyer. Rules are pattern-based and can miss unusual wording. Neither the rules nor the AI know your jurisdiction's mandatory law.
- English-language contracts only for now. Other languages are detected (function-word and script heuristics) and get a warning; the detection is simple and can be wrong on very short or mixed-language documents. Scanned PDFs and photos are read with on-device OCR (English model only, up to 12 pages); OCR can misread digits, so the setup screen asks you to check amounts and periods against the original.
- Masking is pattern-based. Party names are found only when the preamble defines them as `Name (the "Role")`; people's names, addresses and unlabelled numbers are sent as written.
- The market check describes CUAD, a dataset of commercial contracts filed with the US SEC by public companies. It is not a fairness or legality benchmark, the numbers are parsed automatically from the annotated text, and it only covers notice periods and how often a clause type appears.
- AI findings carry a confidence value and a source badge (Rule / AI / Rule + AI). Rule thresholds stay authoritative.
- With AI on, redacted clause text is sent to Anthropic's API. With AI off, nothing leaves the device.

## License

MIT. See [LICENSE](../LICENSE).
