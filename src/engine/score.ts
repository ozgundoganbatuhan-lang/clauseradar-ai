import type { Category, Finding } from './types';
import { CATEGORIES } from './types';

export interface Score {
  index: number; // 0..100, higher = riskier
  label: 'Low' | 'Elevated' | 'High' | 'Severe';
  red: number;
  amber: number;
  green: number;
  byCategory: { category: Category; worst: 'red' | 'amber' | 'green' | 'none'; count: number }[];
}

export function score(findings: Finding[]): Score {
  const red = findings.filter((f) => f.severity === 'red').length;
  const amber = findings.filter((f) => f.severity === 'amber').length;
  const green = findings.filter((f) => f.severity === 'green').length;
  // Diminishing returns so one terrible contract does not flat-line at 100 instantly.
  const raw = red * 12 + amber * 5 - Math.min(green, 4) * 2;
  const index = Math.max(0, Math.min(100, Math.round(100 * (1 - Math.exp(-Math.max(0, raw) / 70)))));
  const label = index < 25 ? 'Low' : index < 50 ? 'Elevated' : index < 75 ? 'High' : 'Severe';
  const byCategory = CATEGORIES.map((category) => {
    const fs = findings.filter((f) => f.category === category);
    const worst = fs.some((f) => f.severity === 'red') ? 'red' : fs.some((f) => f.severity === 'amber') ? 'amber' : fs.length ? 'green' : 'none';
    return { category, worst, count: fs.length } as const;
  });
  return { index, label, red, amber, green, byCategory };
}
