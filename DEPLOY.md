# Deploy: clauseradar-ai

Prepared, **not run**. Run these from this folder, in order, once you approve the deployment.
Everything goes out under your personal GitHub and Vercel accounts (individual student entry).

## 0. Pre-flight (local, safe)

```bash
cd clauseradar-ai                    # repo root
gh auth status                       # must show your PERSONAL GitHub account
npx vercel whoami                    # must show your PERSONAL Vercel account
npm ci
npm test && npm run e2e && npm run build
grep -rl "sk-ant" dist/ && echo "STOP: key in bundle" || echo "OK: no key in dist/"
```

## 1. Git + public GitHub repo

```bash
git init -b main
git add -A
git ls-files | grep -E '(^|/)\.env' | grep -v '\.env\.example$' && echo "STOP: .env staged" || echo "OK: no .env staged"
git commit -m "clauseradar-ai: initial public release"
gh repo create clauseradar-ai --public --source . --push
```

## 2. Vercel project + secret + production deploy

```bash
npx vercel link --yes --project clauseradar-ai
# The key goes in through stdin, so it never appears in shell history or argv:
tr -d '\n' < ~/.config/anthropic/key | npx vercel env add ANTHROPIC_API_KEY production
# Optional: the daily cap is 40 by default; set it explicitly to make it visible in the dashboard:
printf '40' | npx vercel env add AI_DAILY_CAP production
npx vercel --prod
```

After the deploy, paste the production URL into `SUBMISSION.md` and the Devpost form.

Then check the judge test on the live site (no AI call: the script aborts every POST to `/api/analyze`):

```bash
node scripts/judge-check.mjs https://clauseradar-ai.vercel.app   # expect "All 22 checks passed"
```

A local production build (`npm run build && npx vite preview --port 4179`) passes all 22 on 5 Dec. The production deploy from 4 Dec fails 6 of them (`/og.png` and `/ocr/` 404, no market check, older counts), so redeploy before submitting.

## 3. Cost shield on the live deployment

| Limit | Default | Env var |
|---|---|---|
| Per IP | 8 AI calls per 10 minutes | `CLAUSERADAR_RATE_LIMIT` |
| Global, all visitors | 40 Anthropic calls per UTC day (`0` = AI off, instant kill switch) | `AI_DAILY_CAP` |

When a limit trips, `/api/analyze` skips Anthropic, the deterministic offline engine answers, and the UI shows the reason.

**Limits of the design (be aware):** without a KV store the daily counter lives in each serverless instance's memory. Vercel can run several instances and recycles them, so the cap is **best-effort**: the worst case is about 40 × the number of instances alive that day. For a hard global cap, add an Upstash Redis store from the Vercel Marketplace (free tier). It injects `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`), and the code picks it up automatically after a redeploy (`npx vercel --prod`). In every case, also set a monthly **spend limit in the Anthropic Console** as the hard backstop.

Emergency stop without a code change:

```bash
npx vercel env rm AI_DAILY_CAP production --yes
printf '0' | npx vercel env add AI_DAILY_CAP production
npx vercel --prod
```
