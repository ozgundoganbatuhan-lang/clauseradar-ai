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
