> **Judge 60-second test** (offline, no AI key or login needed)
> 1. Open https://clauseradar-ai.vercel.app (or run `npm install && npm run dev` and open http://localhost:5173), click **Load realistic sample** → in about 1 s you see "Export distribution deal · Reviewed as the Supplier · 20 clauses", risk index **92 Severe risk**, **14 high · 2 negotiate · 1 ok**, and a Trust panel that starts with "Offline mode. Instant demo".
> 2. Drag the **FX stress test** slider from 15% to 25% → "Contract value detected: EUR 480,000" and the margin at risk goes from **−EUR 72,000** to **−EUR 120,000** per year. The **§4.2** card "Uncapped penalty / liquidated damages" quotes the 2%-per-day clause with "✓ verbatim quote" and says it consumes the whole order after ~50 days.
> 3. Click **Change party / AI**, choose **Distributor**, switch the **AI review** toggle off if it is on, click **Scan contract** → the same contract drops to **12 Low risk** (1 high · 1 negotiate · 15 ok), and clause 7.2's EUR 1,000 cap now reads "In your favour: very low liability cap for the other side".

# SLAY HACKS 2026: Devpost submission draft

> Everything below is drafted so it can be pasted into Devpost. Fields marked **TODO (owner)** need the participant: links, team details and eligibility confirmation.

## Hackathon facts (checked on the Devpost pages, 3 Dec 2026)

- **Deadline:** The Devpost header and schedule say **25 Dec 2026, 5:00 pm EST** (26 Dec 01:00 Istanbul time). The overview text and rules §2 still say **7 Dec 2026**. **Submit by 7 Dec to be safe.**
- **Judging:** 26–30 Dec. Winners are announced 31 Dec (Devpost schedule).
- **Eligibility:** above the legal age of majority, **students only**, companies and professional organisations excluded. Submit as an individual student, not as a company.
- **Theme:** an open-ended AI project that addresses a real problem with a working prototype (the "Beginner Friendly / Open Ended / Machine Learning/AI" tags).
- **Judging criteria, two versions published:**
  - Rules page: Innovation & Originality 25%, Technical Implementation 25%, Real-World Impact 20%, AI Integration & Responsible Use 15%, UX & Presentation 15%.
  - Sidebar: Innovation & Creativity 30, Technical Execution & Complexity 30, Design & UX 20, Presentation & Impact 20 (this one also asks "is the project fully deployable and practical").
- **Required:** project name + overview, problem & solution, AI implementation, a working demo link (or a video if there is no live demo), screenshots, a source-code repo with setup docs, and a demo video of about 2–4 minutes.
- **Prizes:** Grand $2,000 · Runner-up $1,200 · 3rd $800 · Best Beginner Hack $500 (first-time hackathon participants only) · sponsor credits.

---

## Project name
ClauseRadar AI

## Elevator pitch (≤ 200 chars)
Upload a contract and see hidden penalties, FX risk and IP/liability traps as red/amber/green with verified clause quotes, plus a ready-to-send counter-proposal redline. Not legal advice.

## Project overview / About the project

### Inspiration
Small exporters, freelancers and student founders sign contracts written by the other side, usually without a lawyer. A 2%-per-day late penalty with no cap eats the whole order after 50 days. A 120-day payment term means you are financing your customer. A line like "pre-existing know-how is assigned to the Client" hands over your toolkit. These clauses are easy to miss and costly to discover later.

### What it does (Problem and solution)
- **For whom:** SMEs and exporters, SaaS buyers, freelancers and student founders reviewing B2B contracts.
- Upload a **PDF, DOCX or TXT**. It is parsed in the browser and split into numbered clauses.
- Choose **which party you are**. Risk is relative: the same liability cap is red for one side and "in your favour" for the other.
- A **25-rule engine** with numeric thresholds runs offline. Examples: days until a per-day penalty consumes the order, monthly interest compounded to an annual rate, and auto-renewal opt-out windows.
- **Claude Haiku 5.5** explains each risk in plain English, finds risks the rules missed and drafts balanced replacement wording.
- Every finding is **red / amber / green**, cites the **verbatim clause**, and links to the highlighted text.
- Outputs: a **risk index**, a category heat-map, an **FX stress test** (margin at risk for a currency move), a **word-level redline** downloadable as a `.docx` with tracked changes or as HTML, and an editable **negotiation e-mail**.
- **Compare versions:** upload the original and the revised draft. Clauses are aligned by number and heading (with a wording-similarity fallback), changed clauses get a side-by-side word diff, the rules run on both versions to report risk deltas ("new red flag", "risk removed", "payment term shortened from 120 to 90 days"), and each change gets a better / worse / neutral verdict for your side. A summary ("Their revision made 7 changes: 3 worse for you…; risk index 92 → 93") and the change list go into the e-mail draft and the tracked-changes `.docx`. Rules only and offline; AI optionally explains the deltas under the same masking and checks. The demo uses a clearly labelled fictional v2 of the export sample.
- A **"Not legal advice"** notice is shown on every screen.

### AI implementation
- **Model:** Anthropic **Claude Haiku 5.5** (`claude-haiku-5-5`) via the official `@anthropic-ai/sdk` from one serverless function (`/api/analyze`). The key stays server-side.
- **Structured outputs:** `output_config.format` with a JSON schema. Claude returns typed findings (`ref, clauseId, category, severity, favours, quote, explanation, counterProposal, confidence`), a summary and an e-mail draft.
- **Hybrid design:** deterministic rules produce the baseline. Claude refines those findings (`ref` = rule id) and adds new ones (`ref` = "").
- **Quote check (responsible AI):** every new AI finding has to quote the contract word for word (at least 25 characters and 4 words; only case, whitespace and quote-mark differences are tolerated), so a finding with an invented quote never reaches the list. The check proves the quote exists, not that the explanation is right. Findings whose quote is not in the contract are counted and listed in the Trust panel. AI cannot downgrade a rule's severity.
- **Explanation check:** when AI rewrites the explanation of a rule finding, every number in it must appear in the contract or in the rule's own calculation; otherwise the rule's explanation is kept and counted ("explanations kept / reverted").
- **Privacy:** before the request, e-mail addresses, phone numbers (international format plus common Turkish and US local formats), IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders; other names and addresses are not. They are restored only in the browser. AI can be switched off, and then nothing leaves the device.
- **Measured:** `node scripts/eval.mjs` gives clause-level precision / recall on two sets. On three real third-party contracts from CUAD (CC BY 4.0, labelled before the engine was run on them, labels and rules frozen): rules only 50% / 11%, rules + AI 52% / 58% on 19 labelled clauses. On our own three samples (41 labelled clauses, a regression check because samples, labels and rules share an author): rules only 100% / 98%, rules + AI 98% / 100%. One cached Claude run per contract. The external numbers are the honest ones: the offline rules are tuned to our samples and the AI mode does most of the work on real contracts (`docs/EVAL.md`).
- **Graceful fallback:** a missing key, rate limit, timeout, refusal or malformed JSON all fall back to the rule engine with a visible reason. A per-IP rate limit protects the public demo.

### How we built it

Architecture diagram: `docs/architecture.svg` (PNG copy: `docs/architecture.png`).
React 18 + TypeScript + Vite. pdf.js and mammoth handle in-browser PDF and DOCX extraction. A pure-TypeScript engine handles segmentation, party detection, rules, redaction and party-name masking, quote and explanation checks, a language guard, merge, LCS word diff, scoring and FX parsing. Claude API with structured outputs. A Vercel-style serverless function, and a Vite middleware that runs the same handler locally. Vitest (91 unit tests) and Playwright (27 end-to-end tests plus screenshots). A per-IP limit and a global daily cap (40 Anthropic calls per UTC day) shield the public demo from runaway cost; when either trips, the offline engine runs and the UI says why.

### Challenges we ran into
- **Trusting AI quotes.** Models paraphrase. The quote check maps a canonicalised match back to the original characters, so the UI only ever shows text that is really in the contract.
- **Perspective.** The same clause is good or bad depending on your seat. Rules record *who* a clause burdens (for example "the X's liability shall not exceed…" hurts the counterparty of X), and that is resolved against the party you pick.
- **PDF line wraps.** A wrapped line that starts with "30 days…" looks like clause 30. Requiring clause numbering to stay in order fixed it.
- **Readable redlines.** A raw word diff produced alternating strike/insert fragments. A clean-up pass and a similarity threshold give phrase-level changes instead.

### Accomplishments that we're proud of
- It works offline with the rule engine alone; AI adds explanations and extra findings.
- Findings whose quote is not in the contract are counted and listed.
- The redline uses wording a counterparty could plausibly accept, rather than one-sided demands.

### What we learned
Hybrid systems with deterministic guardrails and an LLM for explanation and drafting are easier to trust and test than a pure-LLM pipeline. Structured outputs plus verification make LLM features testable.

### What's next for ClauseRadar AI
Turkish, German and Arabic contracts, OCR for scanned PDFs, a jurisdiction profile (for example the EU Late Payment Directive and Turkish Commercial Code defaults), clause libraries per industry, and multi-round negotiation history on top of the two-version compare.

## Built with (tags)
`typescript` `react` `vite` `anthropic` `claude` `claude-haiku` `structured-outputs` `pdf.js` `mammoth` `vitest` `playwright` `vercel` `node.js`

## Try it out / Working demo

One click on **Load realistic sample** on the opening screen shows full results for a fictional export contract in about a second: no upload, no AI call, fully deterministic.
- Live demo: https://clauseradar-ai.vercel.app (deployment steps are in `DEPLOY.md`). Access: no login. Click one of the three *fictional sample* cards, or upload your own PDF/DOCX/TXT.
- Source code: https://github.com/ozgundoganbatuhan-lang/clauseradar-ai
- Setup: `npm install && npm run dev` (Node 20+). An `ANTHROPIC_API_KEY` is optional; without it the app runs in offline-rules mode.

## Demo video
**TODO (owner)**: YouTube/Vimeo link (public or unlisted). The script is in `docs/DEMO-VIDEO-SCRIPT.md` (about 3:00).

## Screenshots (upload in this order)
0. `docs/architecture.png`: architecture diagram (vector source: `docs/architecture.svg`)
1. `docs/screenshots/01-landing.png`: landing page with the example finding
2. `docs/screenshots/02-setup.png`: "Which party are you?" + privacy-aware AI toggle
3. `docs/screenshots/04-results.png`: risk index, verdict, Trust panel, FX stress test
4. `docs/screenshots/05-finding-focus.png`: verbatim quote ↔ highlighted clause, counter-proposal
5. `docs/screenshots/06-redline.png`: word-level redline + download
6. `docs/screenshots/07-email.png`: negotiation e-mail draft
7. `docs/screenshots/09-mobile-results-dark.png`: mobile, dark mode
8. `docs/screenshots/10-compare.png`: compare versions, what changed and who it favours

## Limitations and external dependencies (disclosure per rules §7)
- Not legal advice. Pattern-based rules can miss unusual wording, and the tool does not apply jurisdiction-specific mandatory law.
- English contracts only (other languages get a warning, not an analysis), and no OCR.
- The quote check proves that a quote exists in the contract. It does not prove that the AI's explanation is right. Masking is pattern-based: people's names and addresses are not replaced.
- AI mode depends on the Anthropic API (a paid key). Redacted clause text is sent to it when AI is on.
- The sample contracts are fictional and written for this project.
- Development tooling: the code was written with an AI coding assistant (Claude Code). **TODO (owner):** keep or adjust this line. The rules require an accurate description of the technologies used.

## Team
Individual entry: **Özgün Batuhan Doğan**, master's student. No company or organisation is involved. **TODO (owner):** add the Devpost username and confirm student status. Do not tick "Best Beginner Hack" unless this is your first hackathon.
