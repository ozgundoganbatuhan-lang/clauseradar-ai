> **Judge 60-second test** (offline, no AI key or login needed)
> 1. Open https://clauseradar-ai.vercel.app (or run `npm install && npm run dev` and open http://localhost:5173), click **Load realistic sample** → in about 1 s you see "Export distribution deal · Reviewed as the Supplier · 20 clauses", risk index **92 Severe risk**, **14 high · 3 negotiate · 1 ok**, and a Trust panel that starts with "Offline mode. Instant demo".
> 2. Drag the **FX stress test** slider from 15% to 25% → "Contract value detected: EUR 480,000" and the margin at risk goes from **−EUR 72,000** to **−EUR 120,000** per year. The **§4.2** card "Uncapped penalty / liquidated damages" quotes the 2%-per-day clause with "✓ verbatim quote" and says it consumes the whole order after ~50 days. The **§9.1** renewal card ends with a **market check**: "97 CUAD contracts state a notice period to stop a renewal; this one (180 days) is longer than in 74% of them (median 90 days)".
> 3. Still on the demo: above the findings, "German law chosen: EU, German and international references shown"; the **§3.2** "No interest on late payment" card shows **Relevant law to check: BGB § 288** and **Directive 2011/7/EU Art. 7(2)**, each with scope, official link and "Checked 6 Dec 2026". The **Coverage** tab lists an experimental tax note (§2.1 price does not say whether VAT is included) and **13 things we did not check**.
> 4. Click **Change party / AI**, choose **Distributor**, switch the **AI review** toggle off if it is on, click **Scan contract** → the same contract drops to **12 Low risk** (1 high · 1 negotiate · 16 ok), and clause 7.2's EUR 1,000 cap now reads "In your favour: very low liability cap for the other side".
> 5. Back on the home page, click **Same sample with a recorded Claude review** (or the green **Real contract · CUAD** card) → a real Claude Haiku 5.5 response recorded on 4 Dec 2026 is replayed through the live quote and number checks: "Recorded AI run · 4 Dec 2026", risk index **93**, **17 of 17 AI claims verified** (export) or **13 of 13** (real CUAD distributor agreement). The header reads "Recorded run · no API call", and none is made.
> 6. Back on the home page, click **Compare with revised draft** → "Their revision made 7 changes: 3 worse for you, 3 better, 1 neutral; risk index 92 → 94".
> 7. On the report, open **Deadlines**, set the start date to 1 Jan 2027 → "5 Jul 2029 · §9.1 Last day to stop the automatic renewal", quoted verbatim, with an **.ics** export. On the §9.1 card click **What if we rewrite it?** → **Apply counter-proposal** → "§9.1: 1 high → 0 high", risk index **92 → 91** (rule engine only).
> 8. Optional: drop `samples/scanned/export-distribution-photo.png` on the upload box → it is read with **on-device OCR** (the image is not uploaded) and gives the same penalty and payment-term flags.

# SLAY HACKS 2026: Devpost submission text

Paste-ready. Numbers checked on 6 Dec 2026: `npm test` → 156 passed (1 live-API test skipped), `npm run e2e` → 41 passed, `node scripts/judge-check.mjs` → 45 of 45 (local production build), `npm run eval:cuad` (80 CUAD contracts, dev/test) and `node scripts/eval.mjs` → [docs/EVAL.md](https://github.com/ozgundoganbatuhan-lang/clauseradar-ai/blob/main/docs/EVAL.md). Entry: individual student, no company involved. Best Beginner Hack is not claimed.

## Title
ClauseRadar AI: a contract risk radar that shows its work

## Tagline (≤ 200 characters)
Pick your side. ClauseRadar flags contract traps with verbatim quotes, covers 25 CUAD clause types with measured accuracy, links the law to check, lists what it didn't check, and drafts a redline.

## Inspiration
Small exporters, freelancers and student founders sign contracts written by the other side, usually without a lawyer. A 2%-per-day late penalty with no cap eats the whole order after 50 days. A 120-day payment term means you are financing your customer. "Pre-existing know-how is assigned to the Client" hands over your toolkit. None of these look dangerous on a first read, and all of them are expensive to discover later.

I also didn't want another AI tool that sounds confident and can't show where its claims come from. So the design rule was: **every flag must point to words that are really in the contract, and must say which side of the deal it hurts.**

## What it does
- **You pick your seat first.** Risk is relative: the same EUR 1,000 liability cap is a red flag for the Supplier and "in your favour" for the Distributor. ClauseRadar re-scores the whole contract from the side you choose.
- **Upload a PDF, DOCX, TXT, or a scan or photo.** It is parsed in the browser and split into numbered clauses. Scans are read with on-device OCR (tesseract.js served from our own origin): the image never leaves the browser.
- **36 deterministic rules** with numeric checks run offline: for example, how many days until a per-day penalty consumes the order, monthly interest compounded to an annual rate, auto-renewal notice windows, liability caps and exclusions, termination for convenience, exclusivity and IP assignment. On 40 held-out real contracts they surface about half of the risk clauses that CUAD's expert annotators highlighted (details below).
- **Market check.** Every flag is compared with 510 real contracts (CUAD v1, expert-annotated, public SEC filings), with the sample size on screen: "97 CUAD contracts state a notice period to stop a renewal; this one (180 days) is longer than in 74% of them (median 90 days)". Where no number applies it says how common the clause is ("61 of 510 CUAD contracts (12%) contain a liquidated-damages clause"). Deterministic, offline, and labelled as what is common in that dataset, not what is fair.
- **Claude Haiku 5.5** reviews the redacted clauses. It explains each risk in plain English, finds risks the rules missed and drafts balanced replacement wording, returned as typed JSON.
- **Every new AI finding must quote the contract word for word**, or it is dropped and listed in a Trust panel. AI cannot downgrade a rule's severity, and an AI explanation whose numbers don't appear in the contract is reverted to the rule's own text.
- **Outputs:** a risk index, red/amber/green findings linked to the highlighted clause, an FX stress test (margin at risk for a currency move), a word-level redline you can download as a **.docx with real tracked changes**, and an editable negotiation e-mail.
- **Compare versions:** when the other side sends back a revised draft, ClauseRadar aligns the clauses (also when they are renumbered), shows a side-by-side word diff, runs the rules on both versions and gives every change a verdict from your seat: better, worse or neutral. Example: "Their revision made 7 changes: 3 worse for you, 3 better, 1 neutral; risk index 92 → 94."
- **Deadline calendar:** the dates that matter (initial term end, the last day to stop an automatic renewal, notice, cure and payment periods, obligations that survive the end) are read from the contract on your device, dated from a start date you set, and exported as an `.ics` file. Every reminder quotes its clause word for word. Example: "5 Jul 2029 · §9.1 Last day to stop the automatic renewal (180 days notice)" for a start on 1 Jan 2027. Periods with no fixed date (per invoice, per notice) are listed, not invented.
- **"What if we rewrite it?"** Edit a flagged clause, or apply its counter-proposal in one click, and the rule engine re-scores that clause and the risk index instantly (for §9.1: 1 high → 0 high, risk index 92 → 91). Labelled "rule engine only · no AI call · not saved to the report".
- **Share link:** the whole report, contract text included, is compressed into the URL fragment (about 8 kB for the sample; limit 60 kB). Browsers never send the fragment to a server, so there is no upload and no account; the panel warns that anyone with the link can read the contract. When a link is opened, every quote is checked again against the text it carries.
- **Plain English + "Before you sign" checklist:** a hand-written plain version of every rule (reading level about grade 10 → 4, no AI) and a checklist with an on-screen preview, then print or save as PDF: what to fix, what to push back on, which dates to diarise.
- **Open-licence sample library:** two real, lawyer-drafted standard agreements from Common Paper (Mutual NDA v1.0 and Professional Services Agreement, CC BY 4.0, markup removed, wording unchanged). A balanced standard scores far lower than the one-sided fictional sample (PSA as the Customer: 40 vs 92), a useful check against false alarms.
- **Clause spotter (25 of CUAD's 41 clause types in total):** 11 more clause types (anti-assignment, licence grant, audit rights, insurance, warranty period, post-termination duties, ROFR/ROFO/ROFN, no-solicit of staff, joint IP, source-code escrow, non-disparagement) shown as review points with their own held-out test score; weak types carry a visible "low confidence" label, and two types that found nothing on the test set were dropped. Review points never change the risk index.
- **Relevant law to check:** under each finding, the EU / US / German / UK provisions to look at (for example BGB § 288 and Late Payment Directive 2011/7/EU Art. 7(2) under the "no interest on late payment" clause), each with its scope note, official link and check date. Each reference is shown only on cards where it applies (contract type, party role, goods vs services, governing law), checked pair by pair against the official texts (`docs/legal/precision-review-2026-12-06.md`); medium-confidence ones carry a "Check with a lawyer" label. 90 references come from a separate legal-research mapping (`docs/legal/citations.json`); the app only filters and routes them: high/medium confidence only, drafts and rules not in force excluded, filtered to the governing law the contract names. Wording is neutral ("relevant law to check"): it never says a clause is valid or not.
- **Coverage map ("what we did not check"):** per contract, the topics checked and found, checked and not found, and 13 blind spots (indemnities, warranty content, GDPR processor terms, sanctions, worker status, how the governing law treats each clause…) with the clauses that seem to touch on them.
- **Tax (experimental, not evaluated):** withholding tax and gross-up, VAT allocation, tax indemnity, and "is the price inclusive or exclusive of tax?". CUAD has no tax labels, so these are labelled "experimental — not evaluated" and have synthetic tests only.
- "Not legal advice" is shown on every screen.

**Try it in 60 seconds (no login, no API key, no AI spend):** open https://clauseradar-ai.vercel.app and
1. **Load realistic sample** → full rule-engine results in about a second (risk index 92, the §4.2 "Uncapped penalty" card, the §9.1 market check, FX stress test).
2. **Same sample with a recorded Claude review** → a real Claude Haiku 5.5 response recorded on 4 Dec 2026, replayed through the live quote and number checks: "17 of 17 AI claims verified". It is labelled "Recorded AI run" with its date, and no API call is made.
3. **Real contract · CUAD** card → an unmodified third-party distributor agreement (CUAD v1, CC BY 4.0) with its recorded Claude review: 13 of 13 AI quotes verified.
4. **Compare with revised draft** → what changed and who it favours.
5. **Deadlines** tab and **What if we rewrite it?** on any report → the renewal opt-out date as a calendar reminder, and a clause re-scored as you rewrite it. **Professional Services Agreement (Common Paper)** on the home page → a real open-licence template.
6. **Relevant law to check** under the sample's §3.2 card (filtered to the German law the contract names) and the **Coverage** tab → law references with official links, an experimental tax note, and the list of what the scan did not check.

## How it compares
Pasting a contract into a general chatbot gives a fluent summary, but no guarantee that a quoted clause really exists, no fixed notion of which side you are on, and the full unredacted text goes to the provider. Contract-review products such as Spellbook and Harvey are built for lawyers and law firms, on paid plans. ClauseRadar is for the person who signs without a lawyer: the rule engine works offline for free, scores the contract from your seat, refuses any AI claim it cannot pin to the contract's own words, and shows how each clause compares with 510 real contracts.

## How we built it
- **Frontend:** React 18 + TypeScript + Vite. pdf.js and mammoth extract text from PDF and DOCX in the browser; tesseract.js (WebAssembly, self-hosted) reads scans and photos on the device.
- **Engine (pure TypeScript, no DOM):** clause segmentation (including splitting real-world "one paragraph per article" blocks), party detection, the 36 rules, the CUAD market check, identifier redaction and party-name masking, quote and number checks, a language guard, LCS word diff for the redline, scoring, FX parsing and version alignment.
- **AI:** Anthropic Claude Haiku 5.5 via the official `@anthropic-ai/sdk`, called from one serverless function (`/api/analyze`) with structured outputs (`output_config.format` + JSON schema). The key stays server-side.
- **Recorded runs:** the responses from the evaluation runs are stored in `docs/eval/ai-responses.json`. The "recorded Claude review" buttons feed one of them into the same merge and verification code as a live call, so judges can see the AI layer without a key and without cost.
- **Privacy:** before any AI call, e-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders and restored only in the browser. Switch AI off and nothing leaves the device.
- **Cost shield:** a per-IP limit and a daily cap on AI calls. When either trips, or the key is missing, or the model times out or returns malformed JSON, the app falls back to the rule engine and says why.
- **Tests:** 156 unit tests (Vitest) and 41 end-to-end tests (Playwright). They include the .ics export, the what-if re-score, a share link reopened in a fresh tab, the template library, OCR of a photographed page and of an image-only PDF with a check that no request leaves the origin, one that feeds in an invented quote and checks that it is rejected, one that checks the instant demo never claims an AI call, one that checks the recorded review makes zero API requests, and a 375 px mobile and keyboard pass.
- Deployed on Vercel. Code is MIT-licensed. AI assistance: development used an AI coding assistant (Claude Code); the demo video's narration is a synthetic voice (Google Cloud Text-to-Speech).

## How well does it work? (honest numbers)
**Rule engine, 80 real contracts, expert labels that are not ours.** We took 80 commercial contracts from CUAD v1 (CC BY 4.0, public SEC filings) and used CUAD's own expert annotations for 14 risk-relevant clause types as the labels. The contracts were split by contract into 40 dev and 40 test. We rewrote the rules looking only at dev errors, and ran the held-out test split before and after (every test run is logged with a hash of the engine).

| Rules only, held-out test split (40 contracts, 186 expert-labelled spans) | Recall | Precision (strict) |
|---|---|---|
| Before (4 Dec rules) | 5.4% | 11.1% |
| **After (5 Dec rules)** | **51.6%** | **49.1%** |

On the dev split the same rules reach 64.0% / 69.3%; the gap to test is the overfitting the split is meant to show. Precision is strict: a flag on a topic CUAD does not annotate (indemnities, payment terms, FX) counts as wrong.

**Clause spotter, 13 more CUAD categories, same 40 held-out contracts, one test run (6 Dec).** Tuned on dev only (76.3% / 73.1%), then frozen and run once on test: **54.6% recall, 59.1% precision** (194 expert spans; strict, same category). Per category (recall / precision): anti-assignment 74 / 87%, licence grant 71 / 75%, insurance 68 / 60%, warranty period 56 / 56%, audit rights 54 / 45%. Weak: ROFR/ROFO/ROFN found 1 of 13, post-termination duties 4 of 17; four types had fewer than 5 test spans. These six ship labelled "low confidence"; volume restriction (0 of 8) and third-party beneficiary (0 of 3) were dropped. The thresholds were chosen after the test run, and that is stated in docs/EVAL.md.

**AI layer (from 4 Dec; no paid API call was made for this update).** On 3 real CUAD contracts that we labelled ourselves (19 clauses adverse to one side), rules + Claude Haiku 5.5 found 11 of 19 (precision 52%, recall 58%), against 2 of 19 for the 4 Dec rules alone. In those runs **0 of 33 AI items failed the verbatim-quote check**, and 1 AI explanation was reverted for using a number that is not in the contract. That is a small set (3 contracts, one non-lawyer labeller, one AI run per contract): evidence, not a benchmark.

<sub>Regression check only: on our own three fictional samples the rules find 40 of 41 labelled clauses (precision 95%), but the samples, the labels and the rules share an author. Full tables and every miss: https://github.com/ozgundoganbatuhan-lang/clauseradar-ai/blob/main/docs/EVAL.md</sub>

## Challenges we ran into
- **Trusting AI quotes.** Models paraphrase. The quote check normalises case, whitespace and quote marks, then maps the match back to the original characters, so the UI only shows text that is really in the contract. It also refuses quotes shorter than 25 characters or 4 words, which match too easily to prove anything.
- **Perspective.** Each rule records *who* a clause burdens ("the X's liability shall not exceed…" hurts X's counterparty). That is resolved against the party you pick.
- **PDF line wraps.** A wrapped line starting "30 days…" looks like clause 30. Requiring clause numbers to stay in order fixed it.
- **Renumbered revisions.** When a counterparty inserts a clause, every number shifts. Alignment uses number and heading first, then wording similarity.
- **Readable redlines.** A raw word diff produced alternating fragments. A clean-up pass gives phrase-level changes, and the .docx carries them as real tracked changes.
- **Measuring the rules honestly.** Our first external number was 11% recall. Instead of adding rules for the three contracts we had looked at, we used 80 other contracts with CUAD's expert labels, tuned on 40 and kept 40 unseen. Real contracts also broke the segmenter (whole articles in one paragraph, numbering it could not see), so long blocks are now split at paragraph breaks.
- **Showing AI honestly without spending money.** A judge should see the AI layer in one click, but a public button that calls a paid API is a cost risk. Replaying real recorded responses through the live checks, clearly labelled with their date, solved both.

## Accomplishments that we're proud of
- It works fully offline with the rule engine, and degrades gracefully when AI is unavailable.
- AI findings are auditable: every one carries a verbatim quote, a source badge (Rule / AI / Rule + AI) and a confidence value, and anything rejected is listed in the Trust panel.
- We published the low external numbers next to the flattering ones and explained which one to trust.
- Each flag is put next to 510 real contracts with the sample size shown, so "is this normal?" gets a sourced answer instead of an opinion.
- The compare view answers the question people actually ask when a revised draft comes back: what changed, and is it better or worse for me?

## What we learned
A hybrid system, with deterministic rules as guardrails and an LLM for explanation and drafting, is easier to test and to trust than a pure-LLM pipeline. Structured outputs plus verification turn LLM features into something you can write unit tests for. Measuring on contracts we did not write was humbling, and it changed how we describe the rule engine.

## What's next for ClauseRadar AI
Turkish, German and Arabic contracts (the users we started from mostly don't sign in English; we held Turkish back because we have no labelled Turkish contracts to test it on), a live AI evaluation on the CUAD-80 test split, Turkish law references and a lawyer review of the legal mapping, labelled data for the tax checks, a larger external evaluation with more labellers, and multi-round negotiation history on top of the two-version compare.

## Built with
`typescript` `react` `vite` `anthropic` `claude` `claude-haiku` `structured-outputs` `pdf.js` `mammoth` `tesseract.js` `cuad` `vitest` `playwright` `vercel` `node.js` `claude-code`

## Limitations (rules §7 disclosure)
Not legal advice. The "relevant law" references come from a separate AI-assisted legal-research mapping against official sources; they were not reviewed by a qualified lawyer, cover EU, US, German and UK sources only, and are pointers for discussion, not conclusions. The tax checks are experimental and unmeasured. English contracts only (other languages get a warning). OCR runs on the device with an English model, reads up to 12 pages and can misread digits; the app says so on the setup screen. The market check describes CUAD (US SEC filings) and covers notice periods and clause frequency only; it is not a fairness or legality benchmark. The quote check proves a quote exists, not that the explanation is right. Masking is pattern-based: people's names and addresses are not replaced. AI mode depends on the Anthropic API; redacted clause text is sent to it when AI is on. The "recorded Claude review" buttons replay stored responses from 4 Dec 2026 and are labelled as such; a live review needs AI switched on in the setup screen. Sample contracts are fictional; the external evaluation contracts and the real-contract card are from CUAD (CC BY 4.0). The demo video's voice is synthetic.

## Links
- Live demo: https://clauseradar-ai.vercel.app (no login)
- Code: https://github.com/ozgundoganbatuhan-lang/clauseradar-ai
- Video: see "Founder fills before submit" below
- Team: individual student entry. **Do not tick Best Beginner Hack.**

---

## Gallery order (upload in this order)
1. `docs/screenshots/11-recorded-ai.png`: results with the recorded Claude review (17 of 17 AI claims verified). Also use it as the project thumbnail (crop to 3:2).
2. `docs/screenshots/17-relevant-law.png`: §3.2 finding with "Relevant law to check" (BGB §288, Directive 2011/7/EU Art. 7(2)), filtered to the contract's German governing law, official links, "Not legal advice" (capture from the live site after the citation fix; file not created yet)
3. `docs/screenshots/18-coverage.png`: Coverage tab, "What we did not check" blind spots (capture after the fix; file not created yet)
4. `docs/screenshots/14-deadlines.png`: deadline calendar, renewal opt-out date with the verbatim clause and the .ics export
5. `docs/screenshots/15-what-if.png`: "What if we rewrite it?", the counter-proposal applied and re-scored live (92 → 91)
6. `docs/screenshots/13-market-check.png`: a finding card with its CUAD market check
7. `docs/screenshots/10-compare.png`: compare versions, what changed and who it favours
8. `docs/screenshots/16-template-library.png`: one-click real open-licence templates (Common Paper, CC BY 4.0)
9. `docs/screenshots/12-cuad-real.png`: a real third-party contract (CUAD) with its recorded Claude review
10. `docs/screenshots/05-finding-focus.png`: verbatim quote ↔ highlighted clause, counter-proposal
11. `docs/screenshots/06-redline.png`: word-level redline + .docx with tracked changes
12. `docs/screenshots/02-setup.png`: "Which party are you?" + privacy-aware AI toggle
13. `docs/architecture.png`: architecture diagram
14. `docs/screenshots/09-mobile-results-dark.png`: mobile, dark mode

## YouTube description (paste as is)
ClauseRadar AI: a contract risk radar that shows its work. Pick your side of the deal; every AI flag is backed by a verbatim quote from the contract. Not legal advice. Sample contracts are fictional; the real contract is from CUAD (CC BY 4.0). Narration: synthetic voice (Google Cloud TTS).

Live demo: https://clauseradar-ai.vercel.app
Code: https://github.com/ozgundoganbatuhan-lang/clauseradar-ai

0:00 Result first: the uncapped penalty
0:15 Pick your side · rules + a recorded Claude review (no API call)
0:46 Trust panel: verified quotes · FX stress test
1:14 Finding ↔ clause · counter-proposal
1:30 Market check vs 510 real contracts (CUAD)
1:48 New: relevant law, filtered by governing law · coverage blind spots
2:08 Tracked-changes .docx · negotiation e-mail
2:19 Compare versions · deadline calendar (.ics) · what-if live redline
2:32 Honest evaluation: 80 real contracts, held-out test
2:47 On-device OCR · 156 unit + 41 e2e tests

---

## Founder fills before submit
- [ ] YouTube Unlisted link of the final cut (`docs/video/draft/clauseradar-v6-cut.mp4`, 2:58.2, local only; subtitles `clauseradar-v6-cut.en.srt`) → paste into the Devpost video field and the Links section above.
