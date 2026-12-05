import type { Finding } from './types';

/**
 * Plain-language layer. Written once per rule, by hand, from the rule engine's own notes: what the clause does,
 * why it can hurt, and what to ask for, in short everyday words. No AI call. AI-only findings have no plain version.
 */
interface Plain {
  /** What the clause does (neutral, true whatever side you are on). */
  what: string;
  /** Why it can hurt the side it burdens. */
  risk: string;
  /** What to ask for instead. */
  ask: string;
}

export const PLAIN: Record<string, Plain> = {
  'ld-uncapped': { what: 'You pay a fixed fine for every day you are late.', risk: 'There is no top limit, so a long delay can cost more than the whole deal is worth.', ask: 'Ask for a cap, for example 5% of the order, and no fine for delays you cannot control.' },
  'payment-term': { what: 'This sets how many days the buyer has to pay an invoice.', risk: 'A long wait means you fund their business with your cash.', ask: 'Ask for 30 to 60 days, with interest if they pay late.' },
  'late-interest': { what: 'This sets the interest charged when a payment is late.', risk: 'A high rate makes any slip expensive. No rate at all means late payment costs them nothing.', ask: 'Ask for a fair rate that applies to both sides.' },
  'fx-borne': { what: 'This decides who loses money if the exchange rate moves.', risk: 'If it is you, a weaker currency can wipe out your profit.', ask: 'Ask to share the risk, or to reprice if the rate moves more than a set amount.' },
  'liability-uncapped': { what: 'This says how much one side must pay if something goes wrong.', risk: 'With no limit, one claim could cost far more than you earn from the deal.', ask: 'Ask for a cap, for example the fees paid in the last 12 months.' },
  'liability-cap-low': { what: 'This limits how much the other side ever has to pay you.', risk: 'The limit is so low it may not cover a real loss.', ask: 'Ask for a cap linked to the contract value.' },
  'auto-renew': { what: 'The contract renews by itself unless someone says stop in time.', risk: 'Miss the deadline and you are locked in for another full term.', ask: 'Ask for a short notice window and a reminder before it closes. Put the date in your calendar.' },
  'termination-convenience': { what: 'One side can end the contract without giving a reason.', risk: 'If only they can do it, you carry all the uncertainty and any money you put in up front.', ask: 'Ask for the same right for both sides, a longer notice period and payment for work already done.' },
  'breach-only-exit': { what: 'You can only leave if the other side breaks the contract.', risk: 'If the deal simply stops working for you, you are stuck.', ask: 'Ask for a right to leave with notice, the same as theirs.' },
  'unilateral-change': { what: 'The other side can change the terms on its own.', risk: 'They can make the deal worse after you sign.', ask: 'Ask that changes need both sides to agree in writing.' },
  'price-increase': { what: 'The other side can raise the price on its own.', risk: 'Your costs can go up with little warning.', ask: 'Ask for a yearly limit on increases and a right to leave if prices rise.' },
  'cancel-no-liability': { what: 'Orders can be cancelled without paying anything.', risk: 'You may already have made or bought the goods.', ask: 'Ask to be paid for work done and costs you cannot get back.' },
  'sole-discretion-reject': { what: 'The other side can reject your work for any reason.', risk: 'They can refuse to accept or pay without a fair test.', ask: 'Ask for clear acceptance criteria and a time limit to reply.' },
  'force-majeure-excluded': { what: 'This covers events nobody controls, such as floods or strikes.', risk: 'If only one side is excused, the other pays even when it is not their fault.', ask: 'Ask for the same protection for both sides.' },
  'non-compete': { what: 'This stops someone from working with others for a period.', risk: 'It can block your other income, even after the deal ends.', ask: 'Ask to shorten it, narrow it to direct rivals and limit the area.' },
  'ip-preexisting': { what: 'This hands over rights in ideas and tools that existed before the deal.', risk: 'You could lose things you need for your other work.', ask: 'Ask to keep what you owned before, and give only a licence to use it.' },
  'portfolio-ban': { what: 'You may not show this work to anyone else.', risk: 'You cannot use it to win new clients.', ask: 'Ask to show it after launch, or without the client name.' },
  'unlimited-revisions': { what: 'There is no limit on how many changes can be asked for.', risk: 'The work can grow forever for the same price.', ask: 'Ask for a set number of revision rounds and a price for extra ones.' },
  'data-any-purpose': { what: 'The provider can use your data for its own purposes, such as AI training.', risk: 'Your business data could end up helping others.', ask: 'Ask that your data is used only to give you the service.' },
  'data-deletion': { what: 'This says what happens to your data when the contract ends.', risk: 'If it is deleted fast, you may lose it before you can save a copy.', ask: 'Ask for at least 30 days to download your data first.' },
  'suspend-no-notice': { what: 'The service can be switched off without warning.', risk: 'Your business could stop without notice.', ask: 'Ask for advance notice and a chance to fix the problem first.' },
  'no-refund': { what: 'Money paid in advance is not given back.', risk: 'If the contract ends early, you lose what you prepaid.', ask: 'Ask for a refund of unused fees if the other side ends it or breaks it.' },
  'confidential-perpetual': { what: 'This keeps information secret, sometimes forever or only for one side.', risk: 'A one-way or endless duty is hard to keep and easy to break.', ask: 'Ask for a mutual duty with a time limit, such as 3 to 5 years.' },
  'service-credits': { what: 'This promises a level of service, with credits if it is missed.', risk: 'Small credits may be your only remedy for a big outage.', ask: 'Ask for meaningful credits and a right to leave after repeated failures.' },
  'renewal-option': { what: 'One side can extend the contract on its own.', risk: 'You may be held to the deal longer than you planned.', ask: 'Ask that extensions need both sides to agree.' },
  'damages-exclusion': { what: 'Some kinds of loss, such as lost profit, cannot be claimed.', risk: 'Your real loss may be exactly the kind that is excluded.', ask: 'Check it applies to both sides and does not cover their serious breaches.' },
  'liability-cap': { what: 'This limits how much one side has to pay for problems.', risk: 'A cap that only protects one side is unbalanced.', ask: 'Ask for the same cap for both sides, at a level that covers real losses.' },
  'exclusive-remedy': { what: 'This limits what you can claim when something goes wrong.', risk: 'You may only get a repair or a small refund, even for a big problem.', ask: 'Ask to keep your normal rights for serious failures.' },
  exclusivity: { what: 'One side may deal only with the other in this area.', risk: 'You give up other customers or suppliers.', ask: 'Ask for minimum targets from them in return, or a shorter period.' },
  'ip-assignment': { what: 'Ownership of what is created goes to the other side.', risk: 'You may not be able to reuse your own work.', ask: 'Ask that ownership passes only after you are paid, and keep your tools.' },
  'no-challenge': { what: 'You promise never to question their intellectual property.', risk: 'You lose a defence even if their rights are weak.', ask: 'Ask to delete this promise.' },
  'change-of-control': { what: 'If a company is sold or merges, the contract can end or need consent.', risk: 'A sale of your business could put this contract at risk.', ask: 'Ask that a sale or merger does not need consent.' },
  'minimum-commitment': { what: 'One side must buy or sell at least a set amount.', risk: 'If sales are slow, you still have to pay for the minimum.', ask: 'Ask for lower or later targets and no penalty in the first year.' },
  'most-favoured': { what: 'You must give them your best price, as good as any other customer.', risk: 'It limits how you price for others.', ask: 'Ask to limit it to the same products, volumes and terms.' },
  'no-solicit-customers': { what: 'You may not deal with their customers.', risk: 'It can block business you would win anyway.', ask: 'Ask to limit it to customers you met through this deal, for a short time.' },
  'governing-law': { what: 'This picks the country law and the courts for disputes.', risk: 'A foreign court is slow and expensive for you.', ask: 'Ask for neutral arbitration or your own courts.' },
};

/** Plain-language text for a finding, or null when it has none (AI-only findings). */
export function plainFor(f: Pick<Finding, 'ruleId' | 'severity' | 'favours'>): string | null {
  const p = f.ruleId ? PLAIN[f.ruleId] : undefined;
  if (!p) return null;
  if (f.favours === 'you') return `${p.what} Here it works in your favour.`;
  if (f.severity === 'green') return `${p.what} This one looks balanced.`;
  return `${p.what} ${p.risk} ${p.ask}`;
}

const syllables = (w: string) => {
  const x = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!x) return 0;
  if (x.length <= 3) return 1;
  const m = x.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, m?.length ?? 1);
};

/** Flesch-Kincaid grade level: a rough school-grade estimate of how hard a text is to read. */
export function readingGrade(text: string): number {
  const sentences = Math.max(1, (text.match(/[.!?](?:\s|$)/g) ?? []).length);
  const words = text.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
  if (!words.length) return 0;
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round((0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59) * 10) / 10;
}
