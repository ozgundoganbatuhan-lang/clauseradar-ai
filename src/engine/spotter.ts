import { splitSentences } from './segment';
import { isHeading } from './rules';
import type { Clause } from './types';
import { LOW_CONFIDENCE } from './spot-eval';

/**
 * Clause spotter (round 7): finds 13 more CUAD clause types. These are review points, not risk findings: an audit
 * right or an insurance duty is normal in many contracts, so spots never change the risk index or the counts.
 * Each rule looks at ONE sentence and quotes it verbatim. Measured per category on the held-out CUAD test split
 * (docs/EVAL.md); `confidence` is set from that run, not from the dev split.
 */
export type SpotConfidence = 'measured' | 'low';

export interface Spot {
  id: string;
  ruleId: string;
  /** CUAD v1 category name this rule is scored against. */
  cuad: string;
  clauseId: string;
  title: string;
  quote: string;
  explanation: string;
  confidence: SpotConfidence;
}

interface SpotRule {
  id: string;
  cuad: string;
  title: string | ((s: string) => string);
  why: string | ((s: string) => string);
  test: (s: string) => boolean;
}

const NEG = /\b(?:not|no|never|neither|nor|without)\b/i;

export const SPOT_RULES: SpotRule[] = [
  {
    id: 'spot-anti-assignment',
    cuad: 'Anti-Assignment',
    title: 'Transfer needs the other side\'s consent',
    why: 'You cannot hand this contract (or its rights) to someone else without permission. If you might sell the business, merge or move the contract to a group company, ask for a carve-out for those cases and for consent "not to be unreasonably withheld".',
    test: (s) =>
      /\bassign(?:ed|able|ment|s)?\b|\bdelegat|\btransfer(?:red|able)?\b.{0,40}\b(?:this agreement|its rights|any rights|obligations)/i.test(s) &&
      (/\b(?:may|shall|will|can)\s+not\b.{0,80}\b(?:assign|transfer|delegat)|\bnot\s+(?:be\s+)?(?:assignable|assigned|transferable)|\bneither party (?:may|shall|will)\b.{0,60}\bassign/i.test(s) ||
        /\b(?:assign|transfer|delegat).{0,160}\bwithout\b.{0,40}\b(?:consent|approval|permission|authori[sz])/i.test(s) ||
        /\bassign.{0,160}\b(?:null and void|void|voidable|of no (?:force|effect))/i.test(s) ||
        /\bno (?:right to )?assign/i.test(s)) ||
      /\bnot\s+(?:to\s+)?(?:assign|sub-?licen[cs]e)\b|\b(?:cannot|can not)\s+be\s+(?:transferred|assigned)|\b(?:assignment|transfer)\b.{0,80}\bin (?:violation|contravention|breach) of\b/i.test(s),
  },
  {
    id: 'spot-license-grant',
    cuad: 'License Grant',
    title: (s) => {
      const t = [/\bnon-?exclusive\b/i.test(s) ? 'non-exclusive' : /\bexclusive\b/i.test(s) ? 'exclusive' : '', /\bnon-?transferable\b/i.test(s) ? 'non-transferable' : '', /\b(?:perpetual|irrevocable)\b/i.test(s) ? 'perpetual' : '', /\broyalty-?free|fully paid/i.test(s) ? 'royalty-free' : ''].filter(Boolean);
      return t.length ? `Licence granted (${t.join(', ')})` : 'Licence granted';
    },
    why: 'A right to use someone\'s IP (software, brand, content, patents). Check five things: what exactly is licensed, for which purpose, in which territory, for how long, and whether it can be sub-licensed or transferred.',
    test: (s) =>
      !/\b(?:does|do|shall|will) not grant|\bnothing\b.{0,100}\bconstrued\b.{0,30}\bgrant|\bno (?:implied |trademark )*licen|\bshall mean\b|\bmeans\b|\bhas the meaning\b|\b(?:has|have) the (?:full )?(?:right|power|authority) to grant|\binability\b/i.test(s) &&
      (/\b(?:hereby\s+)?grants?\b.{0,220}\b(?:licen[cs]es?|sub-?licen[cs]es?|right to use|rights? to (?:use|reproduce|copy|display|distribute|market|sell|make|host|stream))\b/i.test(s) ||
      /\b(?:is|are|be)\s+(?:hereby\s+)?granted\b.{0,120}\b(?:licen[cs]e|right to use)/i.test(s) ||
      /\blicen[cs]e[sd]?\s+to\s+(?:use|reproduce|copy|display|distribute|sell|market)\b/i.test(s) ||
      /\bmay use and display\b/i.test(s)),
  },
  {
    id: 'spot-audit',
    cuad: 'Audit Rights',
    title: 'Audit / inspection right',
    why: 'One side may inspect the other\'s records or premises. Check how often (once a year is usual), on how much notice, who pays (normally the auditor, unless a material error is found) and that confidentiality applies.',
    test: (s) =>
      /\bright to (?:audit|inspect|examine|review)|\b(?:may|shall be entitled to|is entitled to)\s+(?:audit|inspect|examine)\b|\bconduct (?:an? )?(?:audit|inspection|spot)|\b(?:permit|allow|allows)\b.{0,80}\b(?:inspection|audit|examin)/i.test(s) ||
      /\b(?:audit|inspect|examin\w*|review)\b.{0,80}\b(?:books|records|accounts|facilit\w+|premises)\b/i.test(s) ||
      /\b(?:books|records|accounts)\b.{0,120}\b(?:available|open|subject)\b.{0,20}\b(?:inspection|audit|examination|review)/i.test(s) ||
      /\baudit(?:s|ed)?\b.{0,80}\b(?:notice|business hours|expense|cost|independent|accountant)/i.test(s) ||
      /\b(?:audits?|examinations?|inspections?)\b.{0,30}\b(?:shall|will|may)\b.{0,12}\b(?:be )?(?:made|conducted|performed|carried out)|\bsuch (?:audit|examination|inspection)|\b(?:on-?site|site) inspections?|\bavailable\b.{0,40}\bfor (?:inspection|audit|examination)|\bnotice of an audit|\brequest access to information/i.test(s) ||
      /\b(?:keep|maintain|make and retain|retain)\b.{0,60}\b(?:books of account|books and records)\b/i.test(s),
  },
  {
    id: 'spot-no-solicit-staff',
    cuad: 'No-Solicit Of Employees',
    title: 'No hiring each other\'s staff',
    why: 'You may not recruit or hire the other side\'s people for a while. Check the duration (12 months after the end is common), that it covers only staff who worked on this contract, and that general job adverts are allowed.',
    test: (s) => NEG.test(s) && /\b(?:solicit|hire|employ|recruit|engage|induce|entice)\b.{0,140}\b(?:employees?|personnel|staff|workers|consultants)\b/i.test(s),
  },
  {
    id: 'spot-insurance',
    cuad: 'Insurance',
    title: 'Insurance duty',
    why: 'A party must buy and keep insurance. Check the types and amounts against what your current policy really covers, how long it must run after the contract ends, and whether a certificate or "additional insured" status is required.',
    test: (raw) => {
      const s = raw.replace(/\b(?:[A-Z][a-z]+ )?Insurance (?:Center|Company|Agency)\b|\bunemployment insurance\b/g, '');
      return /\binsurance\b|\badditional insured\b/i.test(s) &&
      (/\b(?:maintain|carry|obtain|procure|keep|purchase|furnish|provide)\b/i.test(s) || /\b(?:polic(?:y|ies)|coverage|certificate|additional insured|insurer|carrier)\b/i.test(s)) &&
      !/\binsurance (?:license|agency|company|products?|business|networking)\b/i.test(s);
    },
  },
  {
    id: 'spot-warranty',
    cuad: 'Warranty Duration',
    title: 'Warranty period',
    why: 'The promise that the goods or software work lasts only for this period. Check when it starts (delivery, acceptance or first use), that it is long enough to find defects, and what the remedy is when something fails.',
    test: (s) =>
      /\bwarranty period\b/i.test(s) ||
      (/\bwarrant(?:y|ies)\b|\bwarrants?\s+(?:that|to)\b/i.test(s) && /\b(?:\d{1,3}|one|two|three|six|twelve|eighteen|twenty-four|thirty|sixty|ninety)\b\s*(?:\(\d+\)\s*)?(?:calendar\s+|business\s+)?(?:days?|months?|years?)\b/i.test(s)) ||
      /\bacceptance period\b/i.test(s) ||
      /\b(?:claims?|report|notify)\b.{0,80}\bwithin\b.{0,30}\b(?:hours|days)\b.{0,30}\b(?:after|of|following|upon) (?:the )?(?:delivery|receipt)/i.test(s),
  },
  {
    id: 'spot-post-termination',
    cuad: 'Post-Termination Services',
    title: 'Duties after the contract ends',
    why: 'Some obligations carry on after termination (handing back material, run-off sales, transition help, keeping records). Check who pays for them, how long they last and that you can actually perform them once the contract is over.',
    test: (s) =>
      (/\b(?:upon|after|following|on|within.{0,40}after)\s+(?:the\s+)?(?:any\s+)?(?:termination|expiration|expiry)\b|\bfollowing the (?:end|termination)\b|\bif this agreement is terminated\b|\bin the event (?:that )?.{0,40}terminates\b/i.test(s) &&
        /\b(?:shall|will|must|may)\b.{0,60}\b(?:continue|provide|deliver|return|transition|assist|sell|fulfil+|complete|furnish|retain|purchase|ship|prepare|notify)\b/i.test(s) &&
        !/\bshall (?:immediately )?(?:terminate|cease)\b/i.test(s)) ||
      /\b(?:transition (?:services|assistance|period)|wind[- ]down|sell[- ]off period|run[- ]off)\b/i.test(s),
  },
  {
    id: 'spot-volume',
    cuad: 'Volume Restriction',
    title: 'Volume or usage limit',
    why: 'There is a ceiling on quantity or use. Check what happens if you need more: an overage price, a right to renegotiate, or a breach.',
    test: (s) =>
      /\b(?:not (?:to )?exceed|no more than|up to a maximum|maximum (?:of|number|quantity|daily)|in excess of|shall be limited to|cap(?:ped)? (?:at|on))\b.{0,100}\b(?:units?|quantit\w+|volumes?|orders?|users?|copies|licen[cs]es|seats?|calls?|pagers?|products?|returns?|shipments?|compounds?)\b/i.test(s) ||
      /\bup to\b.{0,30}\b(?:\d[\d,]*|two hundred|one hundred)\b.{0,40}\b(?:units?|users?|copies|seats?|compounds?|pagers?)\b/i.test(s),
  },
  {
    id: 'spot-rofr',
    cuad: 'Rofr/Rofo/Rofn',
    title: 'Right of first refusal / offer / negotiation',
    why: 'Before dealing with anyone else, one side must first offer the deal here or let this party match it. This slows down or blocks your other deals; check the time limits and what exactly is covered.',
    test: (s) => /\bright of first (?:refusal|offer|negotiation)|\bfirst right (?:of|to) (?:refus|negotiat|offer|purchase)|\bright to match\b|\b(?:pre-?emptive|participation) rights?\b|\bshall offer\b.{0,80}\b(?:the right|an opportunity) to (?:purchase|participate|acquire|buy)|\bshall (?:first )?offer\b.{0,80}\b(?:first|before)\b|\boffer\b.{0,60}\bthe right to (?:purchase|participate|acquire)/i.test(s),
  },
  {
    id: 'spot-joint-ip',
    cuad: 'Joint Ip Ownership',
    title: 'Jointly owned IP',
    why: 'Joint ownership sounds fair but is hard to use: depending on the law, each owner may need the other\'s consent to license or enforce it. Prefer one owner plus a licence to the other.',
    test: (s) =>
      (/\bjointly[- ]owned|\bowned jointly|\bco-?own(?:ed|ership|ers?)?\b|\bjoint(?:ly)? own(?:ed|ership)\b|\bundivided (?:interest|share)/i.test(s) && !/^\W*no\b|\bnot\b.{0,20}\bjointly|\bjoint venture/i.test(s)) ||
      /\bjoint (?:inventions?|intellectual property|ip|developments?|patents?|works?|know-how)\b/i.test(s),
  },
  {
    id: 'spot-escrow',
    cuad: 'Source Code Escrow',
    title: 'Source code escrow',
    why: 'The source code is deposited with a third party and released if the supplier fails. Check the release triggers, that deposits are kept current, and that you are allowed to use the code once released.',
    test: (s) => /\bsource code escrow|\bescrow\b.{0,120}\b(?:source|code|software|deposit materials)|\b(?:source code|software)\b.{0,120}\bescrow|\bdeposit\w*\b.{0,60}\bsource code|\bsource code\b.{0,100}\b(?:deposit|release|most current version)/i.test(s),
  },
  {
    id: 'spot-third-party-beneficiary',
    cuad: 'Third Party Beneficiary',
    title: 'Third-party rights',
    why: 'Says whether people outside the contract (group companies, customers, end users) can enforce it. If you rely on a promise to someone else, or want to exclude such claims, check this sentence.',
    test: (s) =>
      (!/\b(?:no|not|nothing|neither|none)\b/i.test(s) || /\b(?:other than|except|save)\b.{0,60}\b(?:affiliates?|indemnif\w+|licensors?|suppliers?)/i.test(s)) &&
      /\bthird[- ]party beneficiar|\bintended beneficiar|\bconfer upon\b.{0,40}\b(?:any )?(?:person|third)|\b(?:confer|give|create)\b.{0,80}\b(?:rights?|remed\w+|benefits?)\b.{0,80}\b(?:upon|on|to|in)\s+(?:any\s+)?(?:person|third part|entity|other than)/i.test(s),
  },
  {
    id: 'spot-non-disparagement',
    cuad: 'Non-Disparagement',
    title: 'No negative statements',
    why: 'You may not say anything negative about the other side or its products. Check that it is mutual, time-limited and does not stop truthful statements required by law.',
    test: (s) => /\bdisparag|\bderogatory\b|\bdefam|\bnegative (?:statements?|comments?|remarks?|light)\b|\bharmful to\b.{0,40}\b(?:goodwill|reputation)\b/i.test(s),
  },
];

/** CUAD categories the spotter covers, in display order. */
export const SPOT_CATEGORIES = SPOT_RULES.map((r) => r.cuad);

export function spot(clauses: Clause[]): Spot[] {
  const out: Spot[] = [];
  for (const clause of clauses) {
    if (clause.id === '0') continue;
    for (const sentence of splitSentences(clause.text)) {
      if (isHeading(sentence)) continue;
      for (const r of SPOT_RULES) {
        if (out.filter((x) => x.clauseId === clause.id && x.ruleId === r.id).length >= 2) continue;
        if (!r.test(sentence)) continue;
        out.push({
          id: `s${out.length + 1}`,
          ruleId: r.id,
          cuad: r.cuad,
          clauseId: clause.id,
          title: typeof r.title === 'function' ? r.title(sentence) : r.title,
          quote: sentence,
          explanation: typeof r.why === 'function' ? r.why(sentence) : r.why,
          confidence: LOW_CONFIDENCE.has(r.cuad) ? 'low' : 'measured',
        });
      }
    }
  }
  return out;
}
