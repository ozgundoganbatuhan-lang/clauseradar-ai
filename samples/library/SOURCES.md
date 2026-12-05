# Open-licence template library: sources and licence

Two real, lawyer-drafted standard agreements, offered in the app as one-click samples next to the fictional ones. **We did not write them.**

| File in app | Source | Licence | Source commit | SHA-256 of the source Markdown |
|---|---|---|---|---|
| `common-paper-mutual-nda.txt`: Common Paper Mutual NDA, Standard Terms v1.0 | https://github.com/CommonPaper/Mutual-NDA (`Mutual-NDA.md`); https://commonpaper.com/standards/mutual-NDA/1.0 | CC BY 4.0 | `2a3068b6c0ab6015c440f541d5b215bc3ac2f4cb` (2022-06-07) | `51accb97035821280371ff3088871e3866927ef0ce60e64ed5244883f11b6cfe` |
| `common-paper-psa.txt`: Common Paper Professional Services Agreement, Standard Terms | https://github.com/CommonPaper/PSA (`psa.md`); https://commonpaper.com/standards/professional-services-agreement/ | CC BY 4.0 | `3fb650a72d229f6d6e6d64abebae5e83c6699535` (2025-05-23) | `cc11a7dd556e0c1512aed33516dd9d283e5db276e55123a142706ef3ec7f0f1e` |

Downloaded on 6 Dec 2026. Both repositories' READMEs state: "Common Paper agreements are free to use and modify under CC BY 4.0" (https://creativecommons.org/licenses/by/4.0/).

**Attribution:** Common Paper Mutual Non-Disclosure Agreement (Version 1.0) and Common Paper Professional Services Agreement Standard Terms, © Common Paper, Inc., licensed under CC BY 4.0. Not affiliated with or endorsed by Common Paper.

**Changes made** (by `scripts/convert-common-paper.py`): Markdown and HTML markup removed, curly quotes replaced with straight quotes, nested list items written with their section numbers (`1.1`, `1.2` …), a one-line title added. Wording and numbering are otherwise unchanged. The Cover Page (party names, dates, amounts) is not included, because these are blank standard terms: the parties and the variable business terms are filled in on a Cover Page when the agreement is used.

What the rule engine finds on them (offline, 6 Dec 2026): Mutual NDA, neutral view: risk index 1 (0 high, 1 negotiate). PSA as the Customer: 40 (1 high, 6 negotiate); as the Provider: 46. A balanced standard scores far lower than the one-sided fictional export sample (92), which is a useful check against false alarms. The scores are pattern checks, not legal advice.

Not included: a residential lease and an employment offer. We did not find an open-licence or public-domain source we could verify in the time available, so none is shipped.

SHA-256 of the shipped text files (checked by `test/library.test.ts`):
- `common-paper-mutual-nda.txt`: `646becde6f69e682efe8bfa384cd9e5c0e672dd5316a7ac1459b46992b99dab0`
- `common-paper-psa.txt`: `f542c53206510ae9a8d8ea9f4a71044bee43b385563e9a79551c4bb3086d767b`
