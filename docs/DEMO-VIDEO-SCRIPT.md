# ClauseRadar AI: demo video script (final cut v4, 2:58)

This is the script of the final cut. Footage is a continuous capture of the local build with every `/api/analyze` request blocked in the browser, so no API call is made; the AI result on screen is the recorded 4 Dec 2026 Claude run, replayed and labelled as such. Narration: synthetic voice (Google Cloud TTS). Subtitles: [video/subtitles.en.srt](video/subtitles.en.srt).

| Time | Screen | Voice-over |
|---|---|---|
| 0:00 | Result screen (risk index, Trust panel), then the §4.2 "Uncapped penalty" card and its highlighted clause | "A small olive-oil exporter signs a distribution deal written by the buyer. Somewhere in clause 4.2 there's a 2% per day late penalty with no cap. Fifty days late and they've paid for the whole order. ClauseRadar is built to catch that before you sign." |
| 0:16 | Setup screen: "Which party are you?" → Supplier | "First, which side are you on? Risk is relative: a liability cap that protects the buyer hurts the supplier." |
| 0:24 | Scan screen, then results of **Same sample with a recorded Claude review** (badge "Recorded AI run · 4 Dec 2026", risk index 93) | "Thirty-six deterministic rules run first, fully offline. Then Claude Haiku 5.5 reviews the redacted clauses: it explains each risk, looks for anything the rules missed, and drafts balanced wording as structured JSON. This is a real Claude run, recorded on December 4th and replayed through the same checks, so the demo makes no API call. Risk index 93, severe." |
| 0:47 | Trust panel (17 of 17 AI claims verified), FX slider 15% → 25% | "Now the Trust panel. Every new AI finding has to quote the contract word for word. If the quote isn't in the document, the finding is dropped and listed here, so a finding with an invented quote never reaches the list. The check proves the quote exists, not that the explanation is right. Any number that isn't in the contract sends it back to the rule's own text. And the FX stress test: EUR 480,000 a year, a 25% currency swing, and that's 120,000 euros of margin, which clause 2.2 puts entirely on the supplier." |
| 1:20 | Click §4.2 → highlighted clause, open the counter-proposal | "Each finding has a severity, a category and the exact quote, and clicking it jumps to the highlighted clause. This one works out that the penalty eats the whole order after about 50 days, and proposes 0.5% per week capped at 5%." |
| 1:36 | §9.1 renewal card, market-check line | "New: a market check. Every flag is compared with 510 real contracts from the CUAD dataset. This 180-day renewal notice is longer than in 74% of the 97 contracts that state one; the median is 90 days. It shows what is common, not what is fair." |
| 1:54 | Change party → Distributor, offline scan: 12 Low risk, §7.2 "In your favour" | "Now flip sides. As the distributor, the same EUR 1,000 liability cap shows up green, in your favour. Same contract, different seat, different radar." |
| 2:06 | Redline tab, .docx download, E-mail tab | "Accepted counter-proposals turn into a Word file with tracked changes that the other side can accept or reject one by one, and into a polite, firm negotiation e-mail that cites the clause numbers." |
| 2:17 | **Compare with revised draft**: 7 changes, word diff, renumbered §4.2 → §4.3 | "Compare versions: their revised draft made 7 changes: 3 worse for you, 3 better, 1 neutral. Renumbered clauses are matched by wording: old §4.2 is now §4.3." |
| 2:25 | CUAD-80 evaluation card (dev 10.7% → 64.0%, test 5.4% → 51.6% recall) | "How good are the rules? We tested them on 80 real contracts, labelled by CUAD's experts, not by us. On 40 held-out contracts, recall rose from 5% to 52%. The AI numbers come from a smaller set of three contracts." |
| 2:41 | OCR setup screen, then real `npm test` (107 passed) and `npm run e2e` (33 passed) output | "Scans are read on your device with OCR. 107 unit tests and 33 end-to-end tests pass, including one that feeds in an invented quote and checks it is rejected." |
| 2:53 | Landing hero + logo | "ClauseRadar: read the fine print before it reads you." |

## YouTube chapters
```
0:00 Result first: the uncapped penalty
0:16 Pick your side
0:24 Rules + a recorded Claude review (no API call)
0:47 Trust panel: verified quotes · FX stress test
1:20 Finding ↔ clause · counter-proposal
1:36 Market check vs 510 real contracts (CUAD)
1:54 Flip sides: same contract, different radar
2:06 Tracked-changes .docx · negotiation e-mail
2:17 Compare versions: who does the revision favour?
2:25 Honest evaluation: 80 real contracts, held-out test
2:41 On-device OCR · 107 unit + 33 e2e tests
2:53 End
```
