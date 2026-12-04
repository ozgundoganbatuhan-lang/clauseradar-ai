// Renders the fictional sample contracts to PDF (and DOCX if python-docx is available)
// so the upload path can be demoed and tested. Usage: npm run samples
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const names = ['export-distribution', 'saas-subscription', 'freelance-services'];
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const browser = await chromium.launch();
const page = await browser.newPage();
for (const n of names) {
  const text = readFileSync(`samples/${n}.txt`, 'utf8');
  const html = `<html><body style="font:11.5pt/1.5 Georgia,serif;margin:0">${text
    .split('\n')
    .map((l) => (l.trim() ? `<p style="margin:0 0 4pt">${esc(l)}</p>` : '<br>'))
    .join('')}</body></html>`;
  await page.setContent(html);
  await page.pdf({ path: `samples/${n}.pdf`, format: 'A4', margin: { top: '22mm', bottom: '22mm', left: '22mm', right: '22mm' } });
  console.log('wrote', `samples/${n}.pdf`);
}
await browser.close();
try {
  execFileSync('python3', ['scripts/make_docx.py', ...names], { stdio: 'inherit' });
} catch {
  console.log('python-docx not available; skipped DOCX samples');
}
