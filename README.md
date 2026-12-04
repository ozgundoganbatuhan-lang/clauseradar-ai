> **Judge 60-second test** (offline, no AI key or login needed)
> 1. Open https://clauseradar-ai.vercel.app (or run `npm install && npm run dev` and open http://localhost:5173), click **Load realistic sample** → in about 1 s you see "Export distribution deal · Reviewed as the Supplier · 20 clauses", risk index **92 Severe risk**, **14 high · 2 negotiate · 1 ok**, and a Trust panel that starts with "Offline mode. Instant demo".
> 2. Drag the **FX stress test** slider from 15% to 25% → "Contract value detected: EUR 480,000" and the margin at risk goes from **−EUR 72,000** to **−EUR 120,000** per year. The **§4.2** card "Uncapped penalty / liquidated damages" quotes the 2%-per-day clause with "✓ verbatim quote" and says it consumes the whole order after ~50 days.
> 3. Click **Change party / AI**, choose **Distributor**, switch the **AI review** toggle off if it is on, click **Scan contract** → the same contract drops to **12 Low risk** (1 high · 1 negotiate · 15 ok), and clause 7.2's EUR 1,000 cap now reads "In your favour: very low liability cap for the other side".

# ClauseRadar AI

**Read the fine print before it reads you.**

Upload a B2B contract (PDF, DOCX or TXT). ClauseRadar flags hidden penalties, currency (FX) risk and IP or liability traps as **red / amber / green**, pins every flag to a **verbatim clause quote**, and drafts a **counter-proposal redline** and a **negotiation e-mail** you can send back.

> ⚠️ **Not legal advice.** ClauseRadar highlights common risk patterns and drafts wording for discussion. It can miss issues or be wrong. Have a qualified lawyer review important contracts before you sign. The sample contracts in `samples/` are **fictional** and were written for this demo.

![Results](docs/screenshots/04-results.png)

## Who it is for

Small exporters, SaaS buyers, freelancers and student founders who sign contracts written by the other side, usually without a lawyer. They tend to find the 2%-per-day penalty, the 120-day payment term or the "we own your know-how" clause only after it has cost them money.

## What it does

| | |
|---|---|
| **Perspective-aware radar** | Pick which party you are (Supplier, Distributor, Customer, Contractor…). The same liability cap is red for one side and "in your favour" for the other. |
| **25 deterministic rules** | Numeric thresholds: penalty rate per day, how many days until the penalty eats the whole order, payment days, monthly interest compounding, auto-renewal windows, post-term non-competes and more. These run fully offline. |
| **Claude review** | Claude Haiku 5.5 explains each risk in plain English, finds risks the rules missed and drafts balanced replacement wording. It returns JSON through structured outputs. |
| **Quote check** | Every new AI finding has to quote the contract word for word (at least 25 characters and 4 words), so a finding with an invented quote never reaches the list. The check proves the quote exists, not that the explanation is right. Findings whose quote is not in the contract are counted and listed in the Trust panel. AI cannot downgrade a rule's severity. |
| **Explanation check** | When AI rewrites the explanation of a rule finding, every number in it must appear in the contract or in the rule's own calculation. If not, the rule's explanation is kept, and the Trust panel shows "explanations kept / reverted". |
| **Privacy by default** | Files are parsed in the browser. Before the AI call, e-mail addresses, phone numbers (international format plus common Turkish and US local formats), IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders; other names and addresses are not. Placeholders are restored only on your device. You can switch AI off and nothing leaves your machine. |
| **Language guard** | English only. A contract in another language gets a clear warning on the setup and results screens instead of a silent, falsely reassuring empty result. |
| **Compare versions** | Upload two versions of the same contract (or press **Compare with revised draft** for a fictional v2 of the export sample). Clauses are aligned by number and heading, with a wording-similarity fallback for renumbered clauses. Each changed clause gets a side-by-side word diff, the rule engine runs on both versions and reports risk deltas ("new red flag", "risk removed", "payment term shortened from 120 days to 90 days"), and every change gets a verdict from your side: better, worse or neutral. A summary line ("Their revision made 7 changes: 3 worse for you…; risk index 92 → 93"), and the change list goes into the e-mail draft and a tracked-changes `.docx`. Fully offline; AI is optional and only explains the deltas, with the same masking, quote check and number check, and it cannot change a verdict. |
| **Redline + e-mail** | A word-level redline that you can download as a `.docx` with real tracked changes (accept or reject each one in Word, LibreOffice or Google Docs) or as HTML, plus an editable negotiation e-mail. |
| **FX stress test** | Detects the contract value and shows the margin at risk for an adverse currency move. |
| **Graceful degradation** | No key, rate limit, timeout, refusal or malformed output: the app falls back to the rule engine and says why. |

## Run it locally (one command)

Fastest look: open the app and press **Load realistic sample**. It runs the fictional export contract through the offline rule engine and shows full results in about a second, with no upload and no AI call.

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
npm test             # 91 unit tests (Vitest): rules, version alignment + compare diff/verdicts, perspective, quote check, explanation check, redaction + party masking, language guard, redline + docx tracked changes, scoring, FX, API handler, cost cap
npm run e2e          # Playwright (27 tests): one-click demo, compare-versions flow (demo, upload, .docx/e-mail export, AI explanation checks, AI failure, 375 px) + quote-check demo, offline flow, AI flow with an invented quote, reverted AI explanation, party masking, AI failure fallback, cost cap, PDF + DOCX upload, file errors, non-English warning, 375 px mobile + keyboard
node scripts/eval.mjs # precision / recall, external set (3 real CUAD contracts) and own set (3 samples) reported separately; cached AI responses, --ai / --ai-external make 3 live calls each
npm run screenshots  # regenerates docs/screenshots (offline/deterministic, no AI call)
npm run test:live    # optional: one real Claude Haiku 5.5 call on the freelance sample (fractions of a cent)
npm run samples      # regenerate samples/*.pdf and *.docx from the .txt sources
```

## Architecture

![Architecture](docs/architecture.png)

Diagram: [docs/architecture.svg](docs/architecture.svg) (vector) · [docs/architecture.png](docs/architecture.png) (PNG). The mermaid version below is the same flow.

```mermaid
flowchart LR
  A[PDF / DOCX / TXT] -->|pdf.js · mammoth, in browser| B[Clause segmenter]
  B --> C[Party detection + 'which side are you?']
  C --> D[Rule engine · 25 checks]
  D --> E{AI on?}
  E -- no --> H[Merge + score]
  E -- yes --> F[Redact identifiers] --> G["/api/analyze → Claude Haiku 5.5 (structured JSON)"]
  G --> V[Quote check: verbatim match or discard · explanation number check]
  V --> H
  H --> R[Radar UI · Redline · E-mail · FX stress test]
```

- `src/engine/`: pure TypeScript, no DOM. Covers segmentation, rules, redaction and party masking, quote and explanation checks, the language guard, merge, diff/redline, scoring and FX.
- `server/analyze.ts`: the single server-side handler (key handling, validation, per-IP limit, daily cost cap, Claude call, error mapping).
- `api/analyze.ts`: a Vercel Function wrapper around that handler. `vite.config.ts` mounts the same handler for `dev` and `preview`.

## Deploying (not done; needs the owner's approval)

The app is a static Vite build plus one serverless function, so it fits a free host. Exact commands: [DEPLOY.md](DEPLOY.md).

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

`node scripts/eval.mjs` scores clause-level detection against hand-written labels (`scripts/eval-labels.json`) on two sets that are reported separately. Full tables and every miss: [docs/EVAL.md](docs/EVAL.md).

**External set: three real contracts we did not write.** A content licence, a distributor agreement and a support and maintenance agreement, taken unmodified from the CUAD v1 dataset (The Atticus Project, CC BY 4.0; originally public SEC EDGAR exhibits; sources and checksums in [samples/EXTERNAL_SOURCES.md](samples/EXTERNAL_SOURCES.md)). The 19 risky clauses were labelled by reading the contracts before the engine was run on them, and neither the labels nor the rules were changed afterwards.

| Mode (external set) | Clauses flagged | Labelled clauses found | Precision | Recall |
|---|---|---|---|---|
| Rules only | 4 | 2 / 19 | 50% | 11% |
| Rules + AI (Claude Haiku 5.5, one cached run per contract) | 21 | 11 / 19 | 52% | 58% |

This is the number to trust, and it is low. On real contract language the offline rules find about one risky clause in nine: they were written around the wording of our own samples. With AI, recall rises to 58% and about half of the flags fall on clauses the labeller judged acceptable. So on a contract in the wild, ClauseRadar is a first-pass reading aid that misses things, and the AI mode is doing most of the work. In these runs the quote check dropped 0 of 33 AI items and the explanation check reverted 1.

**Own set: the three fictional samples (regression check).** 41 labelled clauses.

| Mode (own set) | Clauses flagged | Labelled clauses found | Precision | Recall |
|---|---|---|---|---|
| Rules only | 40 | 40 / 41 | 100% | 98% |
| Rules + AI (Claude Haiku 5.5, one cached run per sample) | 42 | 41 / 41 | 98% | 100% |

Read this one as a regression check, not a benchmark: the samples, the labels and the rules were written by the same person, and the samples were written to exercise the rules. On these three contracts AI added one labelled clause the rules missed (DDP delivery terms, export §4.1) and one flag on a clause the labels treat as acceptable (SaaS §4.1). In the same runs the quote check dropped 0 of 47 AI items and the explanation check reverted 1 (a "24% per year" figure the AI calculated itself).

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
- English-language contracts only for now. Other languages are detected (function-word and script heuristics) and get a warning; the detection is simple and can be wrong on very short or mixed-language documents. Scanned (image-only) PDFs are rejected with a clear message, because OCR is not included.
- Masking is pattern-based. Party names are found only when the preamble defines them as `Name (the "Role")`; people's names, addresses and unlabelled numbers are sent as written.
- AI findings carry a confidence value and a source badge (Rule / AI / Rule + AI). Rule thresholds stay authoritative.
- With AI on, redacted clause text is sent to Anthropic's API. With AI off, nothing leaves the device.

## License

MIT. See [LICENSE](LICENSE).
