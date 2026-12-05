# Lighthouse 12 reports

Local production build (`npm run build && npx vite preview`), headless Chrome, 6 Dec 2026. "Before" = commit 84190ac (the build on production), "after" = round 6.

| | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Mobile before → after | 84 → **98** | 98 → **100** | 100 → **100** | 91 → **100** |
| Desktop before → after | 99 → **100** | 98 → **100** | 100 → **100** | 91 → **100** |

Fixes: preloaded the three above-the-fold web fonts (CLS 0.20 → 0.001), report screens, the share-link decoder and the template texts split out of the first-load bundle (PDF/DOCX/OCR were already separate chunks), heading order on the landing card, `robots.txt` + `sitemap.xml` (robots.txt was the SPA's HTML before), canonical + robots meta. Scores vary a few points between runs.
