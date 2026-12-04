import { describe, expect, it } from 'vitest';
import { contractValue, findAmounts, fxImpact, parseAmount } from '../src/engine/fx';
import { score } from '../src/engine/score';
import type { Finding } from '../src/engine/types';

const f = (severity: Finding['severity'], category: Finding['category'] = 'Payment'): Finding => ({ id: Math.random().toString(), source: 'rule', clauseId: '1', category, severity, title: '', quote: '', explanation: '', suggestion: '', confidence: 1, verified: true, favours: 'neutral' });

describe('score', () => {
  it('is 0 for a clean contract and rises with red flags, capped at 100', () => {
    expect(score([]).index).toBe(0);
    expect(score([f('amber')]).label).toBe('Low');
    expect(score(Array.from({ length: 14 }, () => f('red'))).index).toBeGreaterThanOrEqual(90);
    expect(score(Array.from({ length: 50 }, () => f('red'))).index).toBeLessThanOrEqual(100);
  });
  it('reports the worst severity per category', () => {
    const s = score([f('amber', 'IP'), f('red', 'IP'), f('green', 'Payment')]);
    expect(s.byCategory.find((c) => c.category === 'IP')?.worst).toBe('red');
    expect(s.byCategory.find((c) => c.category === 'Payment')?.worst).toBe('green');
  });
});

describe('fx', () => {
  it('parses international number formats', () => {
    expect(parseAmount('480,000')).toBe(480000);
    expect(parseAmount('12.000,50')).toBe(12000.5);
    expect(parseAmount('9,500.75')).toBe(9500.75);
  });
  it('finds amounts with codes and symbols and picks the largest as contract value', () => {
    expect(findAmounts('USD 36,000 and €1.000').map((m) => m.currency)).toEqual(['USD', 'EUR']);
    expect(contractValue('fee EUR 1,000; volume EUR 480,000')?.amount).toBe(480000);
    expect(fxImpact(480000, 15)).toBe(72000);
  });
});
