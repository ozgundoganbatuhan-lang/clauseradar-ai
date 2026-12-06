# Precision review of law references, 6 Dec 2026

Scope: every (card → reference) pair the app can show on the four judge paths: the demo (as Supplier), the CUAD sample (as Distributor), the Common Paper Mutual NDA and the Common Paper PSA (as Customer), offline rules engine (recorded AI runs attach to the same rule cards, so they show the same references). Generated from the engine (`lawFor` with the per-reference applicability conditions `GATES` in `src/engine/law.ts`), then checked by hand against the official texts (gesetze-im-internet.de, EUR-Lex CELEX HTML, law.cornell.edu, UNCITRAL CISG text, hcch.net, CURIA).

Rule: a pair stays only if the article is right AND it fits this card (party role, goods vs services, jurisdiction, B2B, sector). When in doubt it was removed. Locked by `test/law-precision.test.ts`.

**Result: 105 pairs before → 38 after.** Not legal advice.

## Demo export distribution (German law), as Supplier: 46 → 22

### Kept

| Card | Reference | Verdict and source |
|---|---|---|
| §3.1 payment-term — Payment term of 120 days | DE German Civil Code (BGB) § 271a(1) (high) | ✅ gesetze-im-internet.de: over 60 days only if expressly agreed and not grossly unfair to the creditor. B2B, German law chosen. |
| §3.1 payment-term — Payment term of 120 days | EU Directive 2011/7/EU Art. 3(5) (high) | ✅ EUR-Lex 32011L0007 Art. 3(5): max 60 calendar days unless expressly agreed and not grossly unfair. B2B. |
| §3.1 payment-term — Payment term of 120 days | EU Directive (EU) 2019/633 on unfair trading practices in the agricultural and food supply chain Art. 3(1)(a) with Art. 1(2) (high) | ✅ EUR-Lex 32019L0633 Art. 3(1)(a)(ii): 60 days for non-perishable agri-food; olive oil is an Annex I TFEU product (15.07). Turnover tiers Art. 1(2) in the scope note. |
| §4.2 ld-uncapped — Uncapped penalty / liquidated damages | DE German Commercial Code (HGB) § 348 (high) | ✅ gesetze-im-internet.de: a merchant's penalty cannot be reduced under § 343 BGB. Card and scope now say so. |
| §4.3 force-majeure-excluded — Force majeure excluded for one side | INTL CISG Art. 79(1) (high) | ✅ UNCITRAL CISG text: exemption for impediment beyond control; damages only (79(5)). Goods, cross-border (Incoterms). Framework-agreement note added. |
| §5.1 sole-discretion-reject — Rejection at sole discretion | DE German Commercial Code (HGB) § 377 (high) | ✅ gesetze-im-internet.de: two-sided commercial sale, inspect and notify without delay or goods deemed approved. |
| §5.1 sole-discretion-reject — Rejection at sole discretion | INTL CISG Art. 38(1) and Art. 39(1)-(2) (high) | ✅ UNCITRAL: examine promptly, notify within reasonable time, max two years (unless contractual guarantee period). |
| §6.1 non-compete — Post-term non-compete / exclusivity | EU Treaty on the Functioning of the EU Art. 101(1) and (3) (medium) | ✅ EUR-Lex 12016E101: general rule for agreements restricting competition; VBER Art. 5 removed because the restraint is on the supplier. |
| §7.2 liability-cap-low — Very low liability cap for the other side | DE German Civil Code (BGB) § 276(3) (high) | ✅ gesetze-im-internet.de: liability for intent cannot be released in advance. Fits a liability cap (§7.2) only. |
| §8.1 ip-preexisting — Your brand could end up owned by the other side | EU Regulation (EU) 2017/1001 (EU Trade Mark Regulation) Art. 21 and Art. 8(3) (high) | ✅ EUR-Lex 32017R1001 Art. 8(3)/21: agent or representative registering the proprietor's mark; card is the trade-mark branch. |
| §10.1 unilateral-change — Other side can change the contract unilaterally | EU Directive (EU) 2019/633 (UTP) Art. 3(1)(c) (high) | ✅ EUR-Lex 32019L0633 Art. 3(1)(c): buyer unilaterally changes terms on quality standards, payment, prices. Agri-food. |
| §3.2 late-interest — No interest on late payment | DE German Civil Code (BGB) § 288(2), (5), (6) (high) | ✅ gesetze-im-internet.de § 288(6) S.1: an advance agreement excluding default interest is "unwirksam". Card text no longer says interest "may be excluded". |
| §3.2 late-interest — No interest on late payment | EU Directive 2011/7/EU (Late Payment Directive) Art. 7(2) (high) | ✅ EUR-Lex Art. 7(2): a term excluding interest for late payment shall be considered grossly unfair. |
| §3.2 late-interest — No interest on late payment | EU Directive 2011/7/EU Art. 3(1) and Art. 2(6) (high) | ✅ EUR-Lex Art. 3(1), 2(6): statutory interest without reminder; reference rate + at least 8 points. |
| §3.2 late-interest — No interest on late payment | INTL UN Convention on Contracts for the International Sale of Goods (CISG, 1980) Art. 78 (high) | ✅ UNCITRAL: interest on sums in arrears, rate not fixed. Goods, cross-border. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | EU Regulation (EC) No 593/2008 (Rome I) Art. 3(1) (high) | ✅ EUR-Lex 32008R0593 Art. 3(1): contract governed by the law chosen. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | EU Rome I Art. 9 (high) | ✅ EUR-Lex Art. 9: overriding mandatory provisions apply regardless of the chosen law. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | EU Regulation (EU) No 1215/2012 (Brussels I bis) Art. 25(1), (5) (high) | ✅ EUR-Lex 32012R1215 Art. 25(1),(5): chosen court exclusive unless agreed otherwise; independent of the contract. Sentence chooses Hamburg courts. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | INTL Hague Convention of 30 June 2005 on Choice of Court Agreements Status (high) | ✅ hcch.net status table: EU and UK bound, US only signed; exclusive choice-of-court agreement in the sentence. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | INTL CISG Art. 1(1) and Art. 6 (high) | ✅ UNCITRAL Art. 1(1), 6: choosing a Contracting State's law brings in the CISG for international sales unless excluded. Goods, cross-border. |
| §11.1 confidential-perpetual — Mutual confidentiality | EU Directive (EU) 2016/943 (Trade Secrets) Art. 2(1)(c) (high) | ✅ EUR-Lex 32016L0943 Art. 2(1)(c): reasonable steps to keep secret; confidentiality clauses evidence them. |
| §2.1 tax-price-basis — Price does not say whether tax is included | EU CJEU joined cases C-249/12 and C-250/12 Tulică and Plavoşin (7 Nov 2013) Judgment (medium) | ✅ CURIA C-249/12: price agreed without reference to VAT, supplier cannot recover VAT, so the price includes VAT. Price-basis card only. |

### Removed

| Card | Reference | Why removed |
|---|---|---|
| §1.2 cancel-no-liability — Orders can be cancelled without liability | EU Directive (EU) 2019/633 (UTP) Art. 3(1)(b) (high) | ❌ Perishable products only (Art. 2(5), 30-day test); olive oil and table olives are not perishable. |
| §1.2 cancel-no-liability — Orders can be cancelled without liability | INTL CISG Art. 25 and Art. 64(1) (high) | ❌ Art. 64(1) is the seller's remedy for buyer breach; it does not describe a buyer's contractual right to cancel. |
| §6.1 non-compete — Post-term non-compete / exclusivity | EU Commission Regulation (EU) 2022/720 (Vertical Block Exemption, VBER) Art. 5(1)(a), Art. 1(1)(f) (high) | ❌ Art. 1(1)(f) non-compete is a buyer obligation; here the SUPPLIER is restricted. |
| §6.1 non-compete — Post-term non-compete / exclusivity | EU Commission Regulation (EU) 2022/720 (VBER) Art. 5(1)(b) and 5(3) (high) | ❌ VBER Art. 5(1)(b)/5(3) cover obligations "causing the buyer"; here the SUPPLIER is restricted. |
| §6.1 non-compete — Post-term non-compete / exclusivity | EU Council Directive 86/653/EEC Art. 20 (high) | ❌ Commercial agents only; no agent in the contract. |
| §7.1 liability-uncapped — Unlimited liability or indemnity | DE German Civil Code (BGB) § 276(3) (high) | ❌ An uncapped indemnity is not a limitation of liability; kept on §7.2 only. |
| §7.1 liability-uncapped — Unlimited liability or indemnity | EU Regulation (EU) 2023/2854 (Data Act) Art. 13(1), (4)(a) (high) | ❌ Data Act Art. 13 covers only terms on data access/use or data-related obligations; no data in the sentence. |
| §7.1 liability-uncapped — Unlimited liability or indemnity | EU Directive (EU) 2024/2853 (new Product Liability Directive) Art. 15 (high) | ❌ PLD Art. 15 protects the injured person only; it does not govern caps or indemnities between the parties. |
| §7.2 liability-cap-low — Very low liability cap for the other side | EU Regulation (EU) 2023/2854 (Data Act) Art. 13(1), (4)(a) (high) | ❌ Data Act Art. 13 covers only terms on data access/use or data-related obligations; no data in the sentence. |
| §7.2 liability-cap-low — Very low liability cap for the other side | EU Directive (EU) 2024/2853 (new Product Liability Directive) Art. 15 (high) | ❌ PLD Art. 15 protects the injured person only; it does not govern caps or indemnities between the parties. |
| §9.2 termination-convenience — Distributor can walk away on 7 days' notice | EU Council Directive 86/653/EEC (Commercial Agents) Art. 15(1)-(3) (high) | ❌ Commercial agents only (Art. 1(2)); distributors buying for resale and service/NDA parties are outside. |
| §9.2 termination-convenience — Distributor can walk away on 7 days' notice | EU Council Directive 86/653/EEC Art. 17 and Art. 19 (high) | ❌ Commercial agents only. |
| §9.2 termination-convenience — Distributor can walk away on 7 days' notice | DE German Commercial Code (HGB) § 89b (applied by analogy to distributors) (medium) | ❌ Distributor indemnity by analogy arises when the principal ends the relationship; here the Distributor itself terminates. |
| §9.2 termination-convenience — Distributor can walk away on 7 days' notice | EU Ingmar GB Ltd v Eaton Leonard Technologies Inc, CJEU C-381/98 (9 Nov 2000) Judgment (medium) | ❌ Commercial agents only. |
| §10.1 unilateral-change — Other side can change the contract unilaterally | EU Regulation (EU) 2019/1150 (P2B) Art. 3(2) (medium) | ❌ Online intermediation services only. |
| §1.1 exclusivity — Exclusivity | EU Commission Regulation (EU) 2022/720 (VBER) Art. 4(b) (high) | ❌ Art. 4(b) concerns restricting where/to whom an exclusive distributor resells; a plain exclusive appointment is not a hardcore restriction. Now shown only if the sentence restricts the buyer's resale; scope text corrected. |
| §3.2 late-interest — No interest on late payment | EU Directive 2011/7/EU Art. 6(1) and Art. 7(3) (high) | ❌ EUR 40 recovery-cost compensation; the clause does not touch it. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | EU Rome I Art. 4(1)(f) and 4(1)(a) (high) | ❌ Applies only absent a choice of law; the sentence chooses German law. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | EU Brussels I bis Art. 4(1) and Art. 7(1)(b) (high) | ❌ Default jurisdiction applies only without a choice of court; the sentence makes an exclusive one. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | INTL CISG Art. 1(1), Art. 2(a) (high) | ❌ Duplicate of CISG Art. 1(1)/6 via the old governing-law alias (alias removed); CUAD is not an international sale. |
| §12.1 governing-law — Governed by the laws of Germany — exclusive courts | INTL Convention on the Recognition and Enforcement of Foreign Arbitral Awards (New York, 1958) Art. II (medium) | ❌ No arbitration in the clause. |
| §2.1 tax-price-basis — Price does not say whether tax is included | EU Council Directive 2006/112/EC (VAT Directive) Art. 44 and Art. 196 (high) | ❌ Services rule; the demo is a sale of goods. |
| §2.1 tax-price-basis — Price does not say whether tax is included | EU VAT Directive 2006/112/EC Art. 138(1) (high) | ❌ Intra-EU goods supply from an EU seller; the demo is DDP Hamburg (seller imports) and the PSA is services. |
| §2.1 tax-price-basis — Price does not say whether tax is included | EU VAT Directive 2006/112/EC Art. 146(1)(a) (high) | ❌ Exports out of the EU; the demo imports into the EU (DDP Hamburg), the PSA is services. |

## CUAD Blackbox distributor (Texas law), as Distributor: 22 → 8

### Kept

| Card | Reference | Verdict and source |
|---|---|---|
| §1.01 exclusivity — Exclusivity | US UCC Article 2 § 2-306(2) (high) | ✅ Cornell UCC 2-306(2): exclusive dealing imposes best efforts on seller and buyer. Goods. |
| §3.02 damages-exclusion — Company excludes lost profits and indirect losses | US UCC Article 2 § 2-719(1)(a), (2), (3) (high) | ✅ Cornell UCC 2-719: limited remedies; consequential damages may be excluded unless unconscionable. Goods. |
| §5.01 damages-exclusion — Company excludes lost profits and indirect losses | US UCC Article 2 § 2-719(1)(a), (2), (3) (high) | ✅ Cornell UCC 2-719: limited remedies; consequential damages may be excluded unless unconscionable. Goods. |
| §5.01 exclusive-remedy — Your remedies are limited | US UCC Article 2 § 2-719(2) (high) | ✅ Cornell UCC 2-719(2): exclusive remedy failing of its essential purpose. Goods; sentence limits remedies to repair or replacement. |
| §8.01 confidential-perpetual — Mutual confidentiality | US Defend Trade Secrets Act, 18 U.S.C. § 1839(3) (medium) | ✅ Cornell 18 U.S.C. 1839(3): reasonable measures to keep secret. |
| §9.05 governing-law — Governed by the laws of State of Texas | US UCC § 1-301 (medium) | ✅ Cornell UCC 1-301: party choice of law where the transaction bears a reasonable relation. |
| §1.01 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ✅ Cornell UCC 2-210: delegation and assignment in sales of goods. Goods contract. |
| §9.07 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ✅ Cornell UCC 2-210: delegation and assignment in sales of goods. Goods contract. |

### Removed

| Card | Reference | Why removed |
|---|---|---|
| §1.01 exclusivity — Exclusivity | US Clayton Act s. 3 (15 U.S.C. § 14) s. 3 (medium) | ❌ 15 U.S.C. 14 needs a condition that the buyer not deal in competitors' goods; §1.01 is a plain exclusive grant. |
| §3.02 damages-exclusion — Company excludes lost profits and indirect losses | INTL CISG Art. 74 (high) | ❌ CUAD: both parties are in Texas, so not different States (CISG Art. 1(1)); PSA is services. |
| §4.02 liability-uncapped — Broad indemnity: check that a liability cap applies to it | US UCC Article 2 § 2-302 (medium) | ❌ Unconscionability adds nothing specific to an indemnity / no-cap card (and is goods-only). |
| §5.01 damages-exclusion — Company excludes lost profits and indirect losses | INTL CISG Art. 74 (high) | ❌ CUAD: both parties are in Texas, so not different States (CISG Art. 1(1)); PSA is services. |
| §9.07 minimum-commitment — Minimum purchase or sales commitment | US UCC Article 2 § 2-306(1) (high) | ❌ Output / requirements quantities, not a fixed minimum commitment. |
| §6.02 termination-convenience — Mutual termination with cure period | US UCC Article 2 § 2-309(3) (high) | ❌ UCC 2-106(3): "termination" excludes ending for breach; NDA/PSA are not sales of goods. |
| §9.05 governing-law — Governed by the laws of State of Texas | INTL Hague Convention of 30 June 2005 on Choice of Court Agreements Status (high) | ❌ No choice of court in the sentence (Texas law only); US has only signed. |
| §9.05 governing-law — Governed by the laws of State of Texas | INTL CISG Art. 1(1) and Art. 6 (high) | ❌ CUAD: both parties in Texas, so not an international sale. |
| §9.05 governing-law — Governed by the laws of State of Texas | INTL CISG Art. 1(1), Art. 2(a) (high) | ❌ Duplicate of CISG Art. 1(1)/6 via the old governing-law alias (alias removed); CUAD is not an international sale. |
| §9.05 governing-law — Governed by the laws of State of Texas | INTL Convention on the Recognition and Enforcement of Foreign Arbitral Awards (New York, 1958) Art. II (medium) | ❌ No arbitration in the clause. |
| §9.05 governing-law — Governed by the laws of State of Texas | US UCC Article 2 § 2-102 (medium) | ❌ Via removed alias; adds nothing on a choice-of-law card. |
| §1.01 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 9 § 9-406(d) (high) | ❌ Protects the party owed money: on CUAD the restricted party is the paying Distributor; the NDA has no payments. |
| §9.07 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 9 § 9-406(d) (high) | ❌ Protects the party owed money: on CUAD the restricted party is the paying Distributor; the NDA has no payments. |
| §9.07 tax-price-basis — Price does not say whether tax is included | US South Dakota v. Wayfair, Inc., U.S. Supreme Court No. 17-494 (21 June 2018) Judgment (medium) | ❌ Price-list sentence does not allocate sales tax. |

## Common Paper Mutual NDA (no governing law), neutral: 10 → 2

### Kept

| Card | Reference | Verdict and source |
|---|---|---|
| §1 confidential-perpetual — Mutual confidentiality | EU Directive (EU) 2016/943 (Trade Secrets) Art. 2(1)(c) (high) | ✅ EUR-Lex 32016L0943 Art. 2(1)(c): reasonable steps to keep secret; confidentiality clauses evidence them. |
| §1 confidential-perpetual — Mutual confidentiality | US Defend Trade Secrets Act, 18 U.S.C. § 1839(3) (medium) | ✅ Cornell 18 U.S.C. 1839(3): reasonable measures to keep secret. |

### Removed

| Card | Reference | Why removed |
|---|---|---|
| §5 termination-convenience — Either side can walk away at any time | US UCC Article 2 § 2-309(3) (high) | ❌ UCC 2-106(3): "termination" excludes ending for breach; NDA/PSA are not sales of goods. |
| §5 termination-convenience — Either side can walk away at any time | EU Council Directive 86/653/EEC (Commercial Agents) Art. 15(1)-(3) (high) | ❌ Commercial agents only (Art. 1(2)); distributors buying for resale and service/NDA parties are outside. |
| §5 termination-convenience — Either side can walk away at any time | EU Council Directive 86/653/EEC Art. 17 and Art. 19 (high) | ❌ Commercial agents only. |
| §5 termination-convenience — Either side can walk away at any time | EU Ingmar GB Ltd v Eaton Leonard Technologies Inc, CJEU C-381/98 (9 Nov 2000) Judgment (medium) | ❌ Commercial agents only. |
| §11 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 9 § 9-406(d) (high) | ❌ Protects the party owed money: on CUAD the restricted party is the paying Distributor; the NDA has no payments. |
| §11 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ❌ Sale of goods only (NDA, PSA are not). |
| §11 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 9 § 9-406(d) (high) | ❌ Protects the party owed money: on CUAD the restricted party is the paying Distributor; the NDA has no payments. |
| §11 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ❌ Sale of goods only (NDA, PSA are not). |

## Common Paper PSA (no governing law), as Customer: 31 → 6

### Kept

| Card | Reference | Verdict and source |
|---|---|---|
| §2.1 ip-assignment — In your favour: provider assigns the IP in what it creates | US Copyright Act, 17 U.S.C. § 204(a) (high) | ✅ Cornell 17 U.S.C. 204(a): transfer of copyright ownership needs a signed writing. Fits an IP assignment of deliverables. |
| §12.6 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 9 § 9-406(d) (high) | ✅ Cornell UCC 9-406(d): anti-assignment term ineffective for accounts; mutual clause in a fee-paying contract, so it protects the Provider's receivables. |
| §4.3 tax-withholding — Withholding tax, no gross-up in this sentence | US Internal Revenue Code, 26 U.S.C. § 1442(a) (with § 1441, § 881) (high) | ✅ Cornell 26 U.S.C. 1442/1441: 30% withholding on US-source FDAP (incl. compensation for services performed in the US) paid to foreign corporations; treaty / ECI exceptions. |
| §4.3 tax-indirect — VAT / sales tax allocation | EU Council Directive 2006/112/EC (VAT Directive) Art. 44 and Art. 196 (high) | ✅ EUR-Lex consolidated 02006L0112-20250414: B2B services taxed where the customer is established; reverse charge. Services contract. |
| §4.3 tax-indirect — VAT / sales tax allocation | US South Dakota v. Wayfair, Inc., U.S. Supreme Court No. 17-494 (21 June 2018) Judgment (medium) | ✅ Cornell 17-494: physical-presence rule overruled; states may require remote sellers to collect sales tax. Sentence allocates sales/use tax. |
| §- personal-data-processing — Data-protection terms (GDPR Art. 28 processor terms, transfers) | EU GDPR Art. 46 (medium) | ✅ EUR-Lex 32016R0679 Art. 46(1): transfers to third countries need appropriate safeguards. Contract mentions personal data (blind-spot pointer). |

### Removed

| Card | Reference | Why removed |
|---|---|---|
| §8.3 liability-uncapped — Unlimited liability or indemnity | EU Regulation (EU) 2023/2854 (Data Act) Art. 13(1), (4)(a) (high) | ❌ Data Act Art. 13 covers only terms on data access/use or data-related obligations; no data in the sentence. |
| §8.3 liability-uncapped — Unlimited liability or indemnity | EU Directive (EU) 2024/2853 (new Product Liability Directive) Art. 15 (high) | ❌ PLD Art. 15 protects the injured person only; it does not govern caps or indemnities between the parties. |
| §8.3 liability-uncapped — Unlimited liability or indemnity | US UCC Article 2 § 2-302 (medium) | ❌ Unconscionability adds nothing specific to an indemnity / no-cap card (and is goods-only). |
| §5.2 termination-convenience — Either side can walk away at any time | US UCC Article 2 § 2-309(3) (high) | ❌ UCC 2-106(3): "termination" excludes ending for breach; NDA/PSA are not sales of goods. |
| §5.2 termination-convenience — Either side can walk away at any time | EU Council Directive 86/653/EEC (Commercial Agents) Art. 15(1)-(3) (high) | ❌ Commercial agents only (Art. 1(2)); distributors buying for resale and service/NDA parties are outside. |
| §5.2 termination-convenience — Either side can walk away at any time | EU Council Directive 86/653/EEC Art. 17 and Art. 19 (high) | ❌ Commercial agents only. |
| §5.2 termination-convenience — Either side can walk away at any time | EU Ingmar GB Ltd v Eaton Leonard Technologies Inc, CJEU C-381/98 (9 Nov 2000) Judgment (medium) | ❌ Commercial agents only. |
| §8.2 damages-exclusion — Lost profits and indirect losses excluded for both sides | US UCC Article 2 § 2-719(1)(a), (2), (3) (high) | ❌ Sale of goods only (PSA is services). |
| §8.2 damages-exclusion — Lost profits and indirect losses excluded for both sides | INTL CISG Art. 74 (high) | ❌ CUAD: both parties are in Texas, so not different States (CISG Art. 1(1)); PSA is services. |
| §9.4 exclusive-remedy — Your remedies are limited | US UCC Article 2 § 2-719(2) (high) | ❌ Sale of goods only (PSA is services). |
| §12.5 exclusive-remedy — Your remedies are limited | US UCC Article 2 § 2-719(2) (high) | ❌ Sale of goods only (PSA is services). |
| §2.1 ip-preexisting — In your favour: assignment of pre-existing IP / know-how | EU Regulation (EU) 2017/1001 (EU Trade Mark Regulation) Art. 21 and Art. 8(3) (high) | ❌ PSA §2.1 is a deliverables assignment, not a trade mark; the card itself was a false positive (carve-out "Except for Pre-Existing Materials" now respected). |
| §4.4 payment-term — Payment term is reasonable | EU Directive 2011/7/EU Art. 3(5) (high) | ❌ PSA §4.4 sentence is about resolving a payment dispute, not a payment period. |
| §4.4 payment-term — Payment term is reasonable | EU Directive (EU) 2019/633 on unfair trading practices in the agricultural and food supply chain Art. 3(1)(a) with Art. 1(2) (high) | ❌ Agri-food only; also the PSA §4.4 sentence sets no payment period. |
| §5.2 termination-convenience — Mutual termination with cure period | US UCC Article 2 § 2-309(3) (high) | ❌ UCC 2-106(3): "termination" excludes ending for breach; NDA/PSA are not sales of goods. |
| §5.2 termination-convenience — Mutual termination with cure period | EU Council Directive 86/653/EEC (Commercial Agents) Art. 15(1)-(3) (high) | ❌ Commercial agents only (Art. 1(2)); distributors buying for resale and service/NDA parties are outside. |
| §5.2 termination-convenience — Mutual termination with cure period | EU Council Directive 86/653/EEC Art. 17 and Art. 19 (high) | ❌ Commercial agents only. |
| §5.2 termination-convenience — Mutual termination with cure period | EU Ingmar GB Ltd v Eaton Leonard Technologies Inc, CJEU C-381/98 (9 Nov 2000) Judgment (medium) | ❌ Commercial agents only. |
| §12.6 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ❌ Sale of goods only (NDA, PSA are not). |
| §12.6 spot-anti-assignment — Transfer needs the other side's consent | US UCC Article 2 § 2-210 (medium) | ❌ Sale of goods only (NDA, PSA are not). |
| §4.3 tax-withholding — Withholding tax, no gross-up in this sentence | EU Council Directive 2003/49/EC (Interest and Royalties) Art. 1(1), Art. 3(b) (high) | ❌ Associated-company interest/royalties only; sentence is about service fees. |
| §4.3 tax-withholding — Withholding tax, no gross-up in this sentence | INTL OECD Model Tax Convention on Income and on Capital Art. 12(1) (medium) | ❌ Royalties article; sentence is about service fees. |
| §4.3 tax-indirect — VAT / sales tax allocation | EU VAT Directive 2006/112/EC Art. 138(1) (high) | ❌ Intra-EU goods supply from an EU seller; the demo is DDP Hamburg (seller imports) and the PSA is services. |
| §4.3 tax-indirect — VAT / sales tax allocation | EU VAT Directive 2006/112/EC Art. 146(1)(a) (high) | ❌ Exports out of the EU; the demo imports into the EU (DDP Hamburg), the PSA is services. |
| §4.3 tax-indirect — VAT / sales tax allocation | EU CJEU joined cases C-249/12 and C-250/12 Tulică and Plavoşin (7 Nov 2013) Judgment (medium) | ❌ Clause expressly allocates taxes to the Customer; Tulică concerns a price silent on VAT. |

## Text and data fixes made in the same pass

- §3.1 card: "presumptively unfair" removed; now the Directive's wording (over 60 days only if expressly agreed and not grossly unfair to the creditor). "Presumed grossly unfair" appears only in Art. 7(3) (recovery costs).
- §3.2 card: no longer says statutory interest "may also be excluded"; now says some laws limit such clauses (BGB § 288(6), Late Payment Directive) and to check with a lawyer.
- §4.2 card and HGB § 348 scope: between merchants the court cannot reduce the penalty (§ 343 BGB not available).
- VBER Art. 4(b) why/scope rewritten (exclusive distribution system; plain appointment not hardcore). UTP Art. 3(1)(b) scope: Art. 2(5) 30-day test. CISG scopes: framework-agreement note; Art. 39(2) guarantee-period carve-out.
- `ip-preexisting` and `ip-assignment` respect "except for / excluding / other than ... pre-existing" carve-outs (PSA §2.1 now reads as an assignment of deliverables to the Customer).
- PSA §8.3: card text now describes a carve-out from the cap instead of "an uncapped indemnity for any and all claims".
- Badge "verify" renamed "Check with a lawyer" (medium-confidence entries).
