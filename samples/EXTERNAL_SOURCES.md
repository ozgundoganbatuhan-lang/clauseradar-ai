# External evaluation contracts: sources and licence

The three files in `samples/external/` are real commercial agreements. **We did not write them.** They are used by `node scripts/eval.mjs` to measure the engine on contracts it was not built around. One of them, the distributor agreement, is also shown unmodified in the app as the **Real contract · CUAD** card, together with the recorded Claude run for it from `docs/eval/ai-responses.json` (no live API call).

## Source

All three come from the **Contract Understanding Atticus Dataset (CUAD) v1**, published by The Atticus Project. The contracts in CUAD were collected from public filings on the US SEC's EDGAR system (each file is an exhibit to a company filing).

- Dataset home: https://www.atticusprojectai.org/cuad
- Official repository: https://github.com/TheAtticusProject/cuad
- Downloaded file: https://github.com/TheAtticusProject/cuad/raw/main/data.zip (`CUADv1.json`), on 2026-12-04
- Archive of record: https://zenodo.org/records/4595826 (DOI `10.5281/zenodo.4595826`)
- **Licence: Creative Commons Attribution 4.0 International (CC BY 4.0)**, https://creativecommons.org/licenses/by/4.0/
- Citation: Hendrycks, D., Burns, C., Chen, A., Ball, S. (2021). *CUAD: An Expert-Annotated NLP Dataset for Legal Contract Review.* arXiv:2103.06268.

## Files

Each file is the `context` field of the named CUAD entry, written out byte for byte. Nothing was edited, trimmed or re-numbered (page-break markers such as `Source: DATA CALL TECHNOLOGIES, SB-2/A, 9/18/2006` are part of the dataset text).

| File | CUAD title (encodes the SEC filer, filing date/form and exhibit) | Reviewed as | Size | SHA-256 |
|---|---|---|---|---|
| `external/cuad-datacall-content-license.txt` | `DataCallTechnologies_20060918_SB-2A_EX-10.9_944510_EX-10.9_Content License Agreement` | Licensor | 14,171 bytes | `20f0f1630d8ae7ba221fbbf9d0449a593605989dfa3c779cafdb9c233bb6ebe7` |
| `external/cuad-blackbox-distributor.txt` | `BLACKBOXSTOCKSINC_08_05_2014-EX-10.1-DISTRIBUTOR AGREEMENT` | Distributor | 17,245 bytes | `0d2edecafe20a5de97f47ed19b08e2df988b3471e3da810944017ec8675adba5` |
| `external/cuad-xacct-support-maintenance.txt` | `XACCT Technologies, Inc.SUPPORT AND MAINTENANCE AGREEMENT` | Licensee | 14,193 bytes | `caf3ed803f22678ad41977cc950225b240d52506d14ad45a3e619f50a4f3fb5b` |

## How they were chosen

From the 510 CUAD contracts, by three criteria fixed before any of them was run through ClauseRadar: under 18 KB, numbered sub-clauses (`1.1`, `1.01`), and a commercial type close to what the tool is for (licence, distribution, support). They were not chosen by how the tool scores on them. Choosing numbered contracts favours the segmenter, so results on unnumbered or very long contracts will be worse.

## Labels

Our own labels of the clauses adverse to the reviewing party are in the `external` block of `scripts/eval-labels.json`. They were written by reading the contracts before the engine was run on them, and are frozen. CUAD's own expert annotations (41 clause categories) were not used: they mark clause types, not whether a clause is adverse to one side. Results: [`docs/EVAL.md`](../docs/EVAL.md).

These contracts are evaluation data. Nothing here is legal advice about them.

## CUAD-80 evaluation subset and the market-check data (added 5 Dec 2026)

- `external/cuad-eval-subset.json`: 80 further CUAD v1 contracts (text unmodified, with CUAD's own expert annotations for 14 categories), selected and split into 40 dev / 40 test by `scripts/cuad-subset.py` (fixed criteria: 4,000-50,000 characters, not one of the three files above; ordered by SHA-1 of the CUAD title). Used by `scripts/eval-cuad.mjs`. Here, unlike for the three files above, CUAD's expert annotations ARE the labels. Each entry records the SHA-256 of its text.
- `src/engine/precedents.json`: counts and number distributions computed from all 510 CUAD contracts by `scripts/build-precedents.mjs`, shown in the app as the "market check". Only aggregate numbers are shipped, no contract text.

Same source, licence (CC BY 4.0) and citation as above.
