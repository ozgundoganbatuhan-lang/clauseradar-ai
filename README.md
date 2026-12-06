# ClauseRadar AI

**Read the fine print before it reads you.**

A contract-risk screening tool for people who sign without a lawyer. Upload a B2B contract (PDF, DOCX, TXT, scan or photo) and say which side you are on. ClauseRadar flags penalties, FX, IP and liability traps as **red / amber / green**, pins every flag to a **verbatim quote**, covers **25 of CUAD's 41 clause types** with accuracy measured on held-out expert-labelled contracts (weak ones say so), shows the **relevant EU / US / German / UK law to check** with official links, lists **what it did not check**, and drafts a **tracked-changes redline** and a **negotiation e-mail**.

> ⚠️ **Not legal advice.** ClauseRadar highlights common risk patterns and drafts wording for discussion. It can miss issues or be wrong, and its law references are pointers for a conversation with a qualified lawyer, not conclusions. The samples in `samples/` are **fictional**, except the CUAD contracts (`samples/external/`) and the Common Paper templates (`samples/library/`), which are real and credited.

![Results with a recorded Claude review: every AI claim verified against the contract text](docs/screenshots/11-recorded-ai.png)

**Who it is for:** small exporters, SaaS buyers, freelancers and student founders signing the other side's paper.

## Try it in 60 seconds

Offline, no AI key, no login. Open https://clauseradar-ai.vercel.app, or run `npm install && npm run dev` and open http://localhost:5173 (Node 20+).

1. Click **Load realistic sample** → "Export distribution deal · Reviewed as the Supplier · 20 clauses", risk index **92 Severe risk**, **14 high · 3 negotiate · 1 ok**, Trust panel "Offline mode. Instant demo".
2. Drag the **FX stress test** slider to 25% → "EUR 480,000", margin at risk **−EUR 120,000**. The **§4.2** penalty card quotes the 2%-per-day clause ("✓ verbatim quote"); the **§9.1** card's **market check** says "97 CUAD contracts … longer than in 74% of them (median 90 days)".
3. **Relevant law.** Above the findings: "German law chosen: EU, German and international references shown". The **§3.2** late-interest card shows "Relevant law to check": **BGB § 288** and **Directive 2011/7/EU Art. 7(2)**, each with its scope, an official link and "Checked 6 Dec 2026".
4. Open the **Coverage** tab → an experimental tax note (§2.1 price does not say whether VAT is included) and **13 things we did not check**, each with the clauses that seem to touch on them.
5. **Change party / AI** → **Distributor**, AI off, **Scan contract** → **12 Low risk**; §7.2's EUR 1,000 cap now reads "In your favour".
6. Home → **Same sample with a recorded Claude review** → a real Claude Haiku 5.5 response from 4 Dec 2026 replayed through the live checks: risk index **93**, **17 of 17 AI claims verified**, "Recorded run · no API call".
7. Home → **Compare with revised draft** → "7 changes: 3 worse for you, 3 better, 1 neutral; risk index 92 → 94".
8. On any report: **Deadlines** (start 1 Jan 2027 → "5 Jul 2029 · §9.1 last day to stop the renewal", `.ics` export), **What if we rewrite it?** on §9.1 → **92 → 91**, **Plain English**, **Before-you-sign checklist**, **Share link** (report in the URL fragment).
9. Home → **Professional Services Agreement (Common Paper)**, a real CC BY 4.0 template → as the Customer **40 Elevated**. Its **Coverage** tab shows review points for anti-assignment (§12.6, "CUAD test: recall 74% · precision 87%"), licence grant, insurance and warranty period, plus withholding-tax and VAT notes.
10. Optional: drop `samples/scanned/export-distribution-photo.png` → **on-device OCR** ("the image was not uploaded"), same penalty and payment flags.

## Proof: numbers you can re-run

| Claim | Number | Re-run with |
|---|---|---|
| Core risk rules on **40 held-out real contracts**, CUAD expert labels (14 categories) | recall **5.4% → 51.6%**, precision **11.1% → 49.1%** (4 Dec → 5 Dec rules) | `npm run eval:cuad -- --split test` |
| **Clause spotter**, 13 more CUAD categories, same held-out contracts, **one** test run | recall **54.6%**, precision **59.1%** (strict, same category); 5 categories measured, 6 shipped as *low confidence*, 2 dropped | same command; per-category table in [docs/EVAL.md](docs/EVAL.md) |
| Dev contracts the rules were tuned on | core 64.0% / 69.3%; spotter 76.3% / 73.1% | `npm run eval:cuad` |
| Rules + Claude Haiku 5.5 on 3 real contracts we labelled (19 clauses) | 11 of 19 found vs 2 of 19 for the 4 Dec rules; **0 of 33 AI quotes failed the verbatim check** | `node scripts/eval.mjs` (cached) |
| Tax checks (withholding, VAT, tax indemnity, price incl./excl. tax) | **not evaluated**: CUAD has no tax labels; synthetic unit tests only | `npm test` |
| Unit tests / end-to-end tests | **156** passed (1 live test skipped) / **41** passed | `npm test` / `npm run e2e` |
| Judge check: the steps above, against a running site | **45 of 45** (every AI POST aborted) | `node scripts/judge-check.mjs <url>` |
| Lighthouse 12, local production build | mobile **98 / 100 / 100 / 100**, desktop **100 / 100 / 100 / 100** | reports in [docs/lighthouse/](docs/lighthouse/) |

Spotter on test (recall / precision): anti-assignment 74 / 87%, licence grant 71 / 75%, insurance 68 / 60%, warranty period 56 / 56%, audit rights 54 / 45%. *Low confidence*: ROFR/ROFO/ROFN (1 of 13), post-termination duties (4 of 17), and four types with under 5 test spans. Dropped: volume restriction, third-party beneficiary.

## How it works

![Architecture: in-browser parsing and rules, optional redacted Claude call, quote check, market check](docs/architecture.png)

- **Perspective-aware rules.** 36 offline checks with numeric thresholds (penalty days, payment days, interest, renewal windows, caps, termination, exclusivity, IP, change of control…). Each records *who* a clause burdens, so the same cap is red for one side and green for the other.
- **Clause spotter.** 11 more CUAD clause types as review points (assignment, licence, audit, insurance, warranty period…). Each shows its own test score; spots never change the risk index.
- **Relevant law to check.** 90 references (EU, US, German, UK, international) from `docs/legal/citations.json`, a mapping produced by a separate legal-research pass, not written by the app. Only high/medium-confidence entries with an official link are shown, each with its scope note and check date, filtered to the governing law the contract names (none named → EU/US with a "depends on governing law" note; UK → the CISG and UCTA s. 26 caveat), and shown only on cards where it applies (contract type, party role, goods vs services; pair-by-pair review against the official texts in `docs/legal/precision-review-2026-12-06.md`). Medium-confidence entries carry a "Check with a lawyer" label. Drafts and rules not in force are excluded. Patterns with no general statute (FX, unlimited revisions, service credits…) say "contract pattern — no statute mapped".
- **Coverage map.** Per contract: what was checked and found, checked and not found, and 13 blind spots (indemnities, warranty content, GDPR processor terms, sanctions, worker status, how the governing law treats each clause…), plus referenced schedules the scan never saw.
- **Tax (experimental).** Withholding / gross-up, VAT allocation, tax indemnity and an "inclusive or exclusive of tax?" check, labelled "experimental — not evaluated".
- **Claude review (optional).** Claude Haiku 5.5 explains risks, finds what rules missed and drafts balanced wording as typed JSON. Every new AI finding must quote the contract word for word or it is dropped and listed in the Trust panel; AI cannot downgrade a rule, and an explanation with a number not in the contract is reverted.
- **Market check.** Flags compared with 510 real CUAD contracts.
- **Privacy.** Files and scans are read in the browser. Before an AI call, e-mails, phones, IBANs, tax IDs and party names are masked and restored only on your device. AI off = nothing leaves the machine.
- **Outputs.** `.docx` with tracked changes, negotiation e-mail, deadline `.ics`, what-if re-score, plain English, checklist, share link, version compare.
- **Cost shield.** Per-IP and daily AI caps; failures fall back to the rules.

Code map: `src/engine/` (rules, spotter, tax, law routing, coverage), `src/parse/` (PDF/DOCX/OCR), `server/analyze.ts` (the one AI handler). Every feature in detail: [docs/DETAILS.md](docs/DETAILS.md).

**How it differs.** A chatbot gives a fluent summary with no guarantee the quoted clause exists or of whose side it takes. Spellbook and Harvey serve law firms on paid plans. ClauseRadar is free, offline, scored from your side, pinned to the contract's words, measured per clause type, and explicit about what it did not check.

## Honest limits

- A screening tool, not a lawyer. Law references say *what to check*, never that a clause is or is not valid; they cover EU, US, German and UK sources only.
- The legal mapping came from a separate AI-assisted research pass against official sources; it was not reviewed by a qualified lawyer.
- English contracts only (other languages get a warning).
- On unseen contracts the core rules surface about half of the expert-highlighted risk clauses; several spotter types are weak and say so. Tax checks are unmeasured.
- The quote check proves a quote exists, not that the explanation is right.
- Masking is pattern-based; OCR is English-only and can misread digits.
- The market check describes US public-company filings: what is common there, not what is fair for you.

## Details

- Features, commands, architecture, cost shield: [docs/DETAILS.md](docs/DETAILS.md) · Evaluation and every miss: [docs/EVAL.md](docs/EVAL.md) · Deployment: [DEPLOY.md](DEPLOY.md) · Video script: [docs/DEMO-VIDEO-SCRIPT.md](docs/DEMO-VIDEO-SCRIPT.md)

```bash
npm install && npm run dev   # http://localhost:5173 (UI + /api/analyze)
npm test                     # 156 unit tests
npm run e2e                  # 41 Playwright tests
node scripts/judge-check.mjs http://localhost:5173   # 38 judge checks, no AI call
```

AI is optional: set `ANTHROPIC_API_KEY` (server-side only).

## License

MIT, see [LICENSE](LICENSE). CUAD v1 data © The Atticus Project, CC BY 4.0. Common Paper Mutual NDA v1.0 and Professional Services Agreement standard terms © Common Paper, Inc., CC BY 4.0 (not affiliated).
