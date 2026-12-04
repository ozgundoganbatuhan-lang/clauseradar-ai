# ClauseRadar AI: demo video script (target 3:15, hard cap 4:00)

SLAY HACKS recommends a video of about 2–4 minutes. Keep this one under 4:00.
Record at 1440×900 with `npm run dev` and AI on. Use the **fictional** export sample. Run one scan before recording so you know the timing; the AI review takes about 15–20 s, so cut that wait in editing or narrate over it.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00–0:15 | Landing page, slow scroll over the hero and the example card | "A small olive-oil exporter signs a distribution deal written by the buyer. Somewhere in clause 4.2 there's a 2% per day late penalty with no cap. Fifty days late and they've paid for the whole order. ClauseRadar is built to catch that before you sign." |
| 0:15–0:30 | Point at the "Not legal advice" bar, then the three fictional sample cards | "It's for exporters, SaaS buyers, freelancers and student founders who sign contracts without a lawyer. It isn't legal advice, and it says so on every screen. These samples are fictional contracts I wrote for the demo." |
| 0:30–0:55 | Click **Export distribution deal**. Setup screen: choose **Supplier**, show the AI toggle text | "First, which side are you on? Risk is relative: a liability cap that protects the buyer hurts the supplier. With AI on, only clause text is sent. E-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names from the preamble are replaced with placeholders first; other names and addresses are not. Switch AI off and nothing leaves the laptop." |
| 0:55–1:10 | Click **Scan contract**. Radar animation and steps | "25 deterministic rules run first, fully offline. Then Claude Haiku 5.5 reviews the redacted clauses: it explains each risk, looks for anything the rules missed, and drafts balanced replacement wording as structured JSON." |
| 1:10–1:50 | Results: gauge 90+, counts, verdict, **Trust panel** ("verified", "discarded", "explanations kept / reverted"; open "Show discarded AI claims" if the run has one), FX slider dragged from 15% to 25% | "Risk index 92, severe. Now the Trust panel. Every new AI finding has to quote the contract word for word. If the quote isn't in the document, the finding is dropped and listed here, so a finding with an invented quote never reaches the list. The check proves the quote exists, not that the explanation is right. When AI rewrites a rule's explanation, any number that isn't in the contract sends it back to the rule's own text. And the FX stress test: EUR 480,000 a year, a 25% currency swing, and that's 120,000 euros of margin, which clause 2.2 puts entirely on the supplier." |
| 1:50–2:15 | Findings list: click **§4.2** to jump to the highlighted clause; open the counter-proposal | "Each finding has a severity, a category and the exact quote, and clicking it jumps to the highlighted clause. This one works out that the penalty eats the whole order after about 50 days, and proposes 0.5% per week capped at 5%." |
| 2:15–2:30 | Go back to Setup, pick **Distributor**, scan again offline, and show "In your favour: very low liability cap" | "Now flip sides. As the distributor, the same EUR 1,000 liability cap shows up green, in your favour. Same contract, different seat, different radar." |
| 2:30–2:50 | **Redline** tab, scroll, click **Download .docx (tracked changes)** and open it in Word to show the revisions; then the **E-mail draft** tab | "Accepted counter-proposals turn into a Word file with tracked changes that the other side can accept or reject one by one, and into a polite, firm negotiation e-mail that cites the clause numbers. You can edit it before you send it." |
| 2:50–3:07 | Quick cuts: terminal with `npm test` (62 passed) and `npm run e2e`; README architecture diagram | "Built with React, TypeScript and Vite, the Claude API, pdf.js and mammoth. There are 62 unit tests and a Playwright suite, including a test that feeds in an invented quote and checks it gets rejected. It works offline with the rule engine alone; AI adds explanations and extra findings." |
| 3:07–3:15 | Back to the landing hero + logo | "ClauseRadar: read the fine print before it reads you." |

## Optional 10-second insert (offline, deterministic)
Before the AI run, click **Load realistic sample demo** and show the box labelled **Demo of the quote check** in the Trust panel: one made-up claim, injected by the demo and rejected with "quote not found in the contract". Say on camera that it is a demonstration and not an AI output.

## Recording checklist
- [ ] Close other tabs and notifications. Zoom the browser to 100%. Use light mode.
- [ ] Confirm the status pill shows "AI online · Claude Haiku 5.5" before recording.
- [ ] Show the disclaimer and the "Fictional sample" tag at least once.
- [ ] Upload to YouTube or Vimeo as **Public** or **Unlisted** and paste the link into Devpost.
