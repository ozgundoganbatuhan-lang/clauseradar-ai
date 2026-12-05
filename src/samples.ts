import exportTxt from '../samples/export-distribution.txt?raw';
import exportV2Txt from '../samples/export-distribution-v2.txt?raw';
import freelanceTxt from '../samples/freelance-services.txt?raw';
import saasTxt from '../samples/saas-subscription.txt?raw';

export interface Sample {
  id: string;
  title: string;
  who: string;
  blurb: string;
  you: string;
  text: string;
}

/** All samples are fictional and written for this demo. */
export const SAMPLES: Sample[] = [
  { id: 'export', title: 'Export distribution deal', who: 'Olive-oil exporter → EU distributor', blurb: 'EUR pricing, 120-day terms, daily penalties, brand ownership.', you: 'Supplier', text: exportTxt },
  { id: 'saas', title: 'SaaS subscription', who: 'Small business buying a cloud tool', blurb: 'Auto-renewal, AI training on your data, 3-month liability cap.', you: 'Customer', text: saasTxt },
  { id: 'freelance', title: 'Freelance design contract', who: 'Student designer ↔ studio', blurb: 'IP grab, unlimited revisions, 10%/day penalty, 2-year non-compete.', you: 'Contractor', text: freelanceTxt },
];

/** Fictional "revised draft" of the export sample, as if returned by the counterparty. Used by the compare-versions demo. */
export const REVISED_SAMPLE = { of: 'export', title: 'Export distribution deal — revised draft (v2)', text: exportV2Txt };

/**
 * Loaded on click (kept out of the first-load bundle).
 * Real, lawyer-drafted open-licence standard agreements (Common Paper, CC BY 4.0). Markup removed only; see
 * samples/library/SOURCES.md for source commits, hashes and the exact changes.
 */
export const LIBRARY: (Omit<Sample, 'text'> & { attribution: string; url: string; load: () => Promise<string> })[] = [
  { id: 'cp-nda', title: 'Mutual NDA (Common Paper v1.0)', who: 'Two companies sharing confidential information', blurb: 'Standard terms drafted by a committee of 40+ lawyers. Mutual, so it is reviewed neutrally.', you: '', load: () => import('../samples/library/common-paper-mutual-nda.txt?raw').then((m) => m.default), attribution: 'Common Paper Mutual NDA v1.0, CC BY 4.0', url: 'https://github.com/CommonPaper/Mutual-NDA' },
  { id: 'cp-psa', title: 'Professional Services Agreement (Common Paper)', who: 'Consultancy or agency ↔ business customer', blurb: 'Deliverables, acceptance, IP assignment, liability caps. Reviewed as the Customer.', you: 'Customer', load: () => import('../samples/library/common-paper-psa.txt?raw').then((m) => m.default), attribution: 'Common Paper Professional Services Agreement, CC BY 4.0', url: 'https://github.com/CommonPaper/PSA' },
];
