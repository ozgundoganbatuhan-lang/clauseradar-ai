// Vercel serverless function (Node.js runtime, Web-standard Request/Response handlers).
// Set ANTHROPIC_API_KEY in the project's environment variables. Without it, the app
// still works: the browser falls back to the offline rule engine.
import { handleAnalyze, health } from '../server/analyze.js';

const json = (r: { status: number; body: unknown }) =>
  new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function GET() {
  return json(health());
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ status: 400, body: { error: 'Invalid JSON.' } });
  }
  const ip = (request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
  return json(await handleAnalyze(body, undefined, ip));
}
