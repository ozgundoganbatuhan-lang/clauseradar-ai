# ClauseRadar AI

**Read the fine print before it reads you.**

Upload a B2B contract (PDF, DOCX, TXT, or a scan or photo) and say which side of the deal you are on. ClauseRadar flags hidden penalties, currency (FX) risk and IP or liability traps as **red / amber / green**, pins every flag to a **verbatim clause quote**, compares it with **510 real contracts**, and drafts a **tracked-changes redline** and a **negotiation e-mail** you can send back.

> ⚠️ **Not legal advice.** ClauseRadar highlights common risk patterns and drafts wording for discussion. It can miss issues or be wrong. Have a qualified lawyer review important contracts before you sign. The sample contracts in `samples/` are **fictional** and were written for this demo.

![Results with a recorded Claude review: every AI claim verified against the contract text](docs/screenshots/11-recorded-ai.png)

**Who it is for:** small exporters, SaaS buyers, freelancers and student founders who sign the other side's contract without a lawyer, and find the 2%-per-day penalty, the 120-day payment term or the "we own your know-how" clause only after it has cost them money.

## Try it in 60 seconds

Offline, no AI key, no login. Open https://clauseradar-ai.vercel.app, or run `npm install && npm run dev` and open http://localhost:5173 (Node 20+).

1. Click **Load realistic sample** → in about 1 s: "Export distribution deal · Reviewed as the Supplier · 20 clauses", risk index **92 Severe risk**, **14 high · 3 negotiate · 1 ok**, and a Trust panel that starts with "Offline mode. Instant demo".
2. Drag the **FX stress test** slider from 15% to 25% → "Contract value detected: EUR 480,000", margin at risk **−EUR 72,000 → −EUR 120,000** per year. The **§4.2** "Uncapped penalty / liquidated damages" card quotes the 2%-per-day clause ("✓ verbatim quote") and says it consumes the whole order after ~50 days. The **§9.1** renewal card ends with a **market check**: "97 CUAD contracts state a notice period to stop a renewal; this one (180 days) is longer than in 74% of them (median 90 days)".
3. Click **Change party / AI**, choose **Distributor**, switch **AI review** off if it is on, click **Scan contract** → the same contract drops to **12 Low risk** (1 high · 1 negotiate · 16 ok), and clause 7.2's EUR 1,000 cap now reads "In your favour: very low liability cap for the other side".
4. Back on the home page, click **Same sample with a recorded Claude review** (or the green **Real contract · CUAD** card) → a real Claude Haiku 5.5 response recorded on 4 Dec 2026 is replayed through the live quote and number checks: "Recorded AI run · 4 Dec 2026", risk index **93**, **17 of 17 AI claims verified** (export) or **13 of 13** (a real CUAD distributor agreement). The header says "Recorded run · no API call", and none is made.
5. Back on the home page, click **Compare with revised draft** → "Their revision made 7 changes: 3 worse for you, 3 better, 1 neutral; risk index 92 → 94".
6. Optional: drop `samples/scanned/export-distribution-photo.png` (a photographed page) on the upload box → it is read with **on-device OCR** ("the image was not uploaded"), and the scan finds the same penalty and payment-term flags as the text version.

## Proof: numbers you can re-run

| Claim | Number | Re-run with |
|---|---|---|
| Rules on **40 held-out real contracts**, scored against CUAD's expert labels (not ours) | recall **5.4% → 51.6%**, precision **11.1% → 49.1%** (4 Dec rules → 5 Dec rules) | `npm run eval:cuad -- --split test` |
| Same rules on the 40 dev contracts they were tuned on | 64.0% recall / 69.3% precision (the gap to test is the overfitting the split exposes) | `npm run eval:cuad` |
| Rules + Claude Haiku 5.5 on 3 real contracts we labelled (19 clauses) | 11 of 19 found vs 2 of 19 for the 4 Dec rules alone; **0 of 33 AI quotes failed the verbatim check** | `node scripts/eval.mjs` (cached responses) |
| Unit tests | **107 passed**, 1 live-API test skipped unless `LIVE=1` | `npm test` |
| End-to-end tests | **33 passed** (incl. OCR with no request leaving the origin, an invented AI quote being rejected, the recorded review making zero API calls, 375 px mobile + keyboard) | `npm run e2e` |

The AI-layer number is small (3 contracts, one non-lawyer labeller, one run each): evidence, not a benchmark. Full tables and every miss: [docs/EVAL.md](docs/EVAL.md).

## How it works

![Architecture: in-browser parsing and rules, optional redacted Claude call, quote check, market check](docs/architecture.png)

- **Perspective-aware rules.** 36 deterministic checks with numeric thresholds (penalty rate per day and days until it eats the order, payment days, compounding interest, renewal windows, liability caps and exclusions, termination for convenience, exclusivity, IP assignment, change of control, minimum commitments…). Each rule records *who* a clause burdens, so the same cap is red for one side and green for the other. They run fully offline.
- **Claude review (optional).** Claude Haiku 5.5 explains each risk in plain English, finds risks the rules missed and drafts balanced replacement wording, returned as typed JSON through structured outputs. The key stays server-side in one function, `/api/analyze`.
- **Quote check.** Every new AI finding must quote the contract word for word (at least 25 characters and 4 words) or it is dropped and listed in the Trust panel. AI cannot downgrade a rule's severity, and an AI explanation that uses a number not found in the contract is reverted to the rule's own text.
- **Market check.** Each flag is compared with 510 real commercial contracts (CUAD v1, public SEC filings), with the sample size on screen; series with fewer than 50 contracts are not quoted.
- **Privacy by default.** Files and scans are read in the browser. Before an AI call, e-mails, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders that are restored only on your device. Switch AI off and nothing leaves the machine.
- **Compare versions.** Clauses are aligned even when renumbered; each change gets a word diff and a verdict from your seat.
- **Outputs.** Risk index, findings linked to the highlighted clause, FX stress test, a `.docx` with real tracked changes, and an editable negotiation e-mail.
- **Recorded runs.** The "recorded Claude review" buttons replay stored evaluation responses through the same checks as a live call: no key, no spend.
- **Cost shield.** Per-IP and daily caps on AI calls; on any failure the app falls back to the rule engine and says why.

Code map: `src/engine/` (pure TypeScript rules and checks), `src/parse/` (PDF/DOCX/OCR), `server/analyze.ts` (the one AI handler).

**How it differs from what people use today.** Pasting a contract into a general chatbot gives a fluent summary, but no guarantee the quoted clause exists, no fixed notion of which side you are on, and the full unredacted text goes to the provider. Contract-review products such as Spellbook and Harvey are built for lawyers and law firms, on paid plans. ClauseRadar is aimed at the person signing without a lawyer: it works offline for free, scores from your side, refuses any AI claim it cannot pin to the contract's own words, and shows how the clause compares with real contracts.

## Honest limits

- A screening tool, not a lawyer: rules can miss unusual wording and know no jurisdiction's mandatory law.
- English contracts only. Other languages are detected and get a clear warning instead of a falsely reassuring empty result.
- On unseen real contracts the rules surface about half of the expert-highlighted risk clauses. Strict precision counts flags on topics CUAD does not annotate (indemnities, payment terms, FX) as wrong.
- The quote check proves a quote exists, not that the explanation is right. Paraphrased but valid AI findings are dropped, which costs recall.
- Masking is pattern-based: people's names and addresses are sent as written when AI is on.
- OCR uses an English model, reads up to 12 pages and can misread digits; the setup screen asks you to check amounts.
- The market check describes CUAD (US public-company filings): what is common there, not what is fair or legal for you.
- The daily AI cap is per instance unless a KV store is configured; the Anthropic spend limit is the backstop.

## Details

- Every feature, all commands, architecture diagram, cost shield, deployment: [docs/DETAILS.md](docs/DETAILS.md)
- Evaluation protocol, tables and every miss: [docs/EVAL.md](docs/EVAL.md)
- Deployment steps: [DEPLOY.md](DEPLOY.md)
- Demo video script: [docs/DEMO-VIDEO-SCRIPT.md](docs/DEMO-VIDEO-SCRIPT.md)

```bash
npm install && npm run dev   # http://localhost:5173 (UI + /api/analyze)
npm test                     # 107 unit tests
npm run e2e                  # 33 Playwright tests
npm run screenshots          # regenerate docs/screenshots (offline, no AI call)
```

AI is optional: set `ANTHROPIC_API_KEY` (server-side only, never bundled). Without it the status pill shows "Offline rules engine" and everything else still works.

## License

MIT, see [LICENSE](LICENSE). CUAD v1 data © The Atticus Project, CC BY 4.0.
