import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyCap, reserveDailyAiCall, resetMemoryBudget, restStoreFromEnv, setCounterStore, type CounterStore } from '../server/aiBudget';
import { handleAnalyze } from '../server/analyze';

const body = { you: null, other: null, clauses: [{ id: '1.1', heading: 'H', text: 'The Customer shall pay within 90 days.' }], ruleFindings: [] };
const okClient = () => ({ messages: { create: vi.fn().mockResolvedValue({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"summary":"s","findings":[],"negotiationEmail":"e"}' }] }) } });

let env: NodeJS.ProcessEnv;
beforeEach(() => {
  env = { ...process.env };
  delete process.env.AI_DAILY_CAP;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  setCounterStore(undefined);
  resetMemoryBudget();
});
afterEach(() => {
  process.env = env;
  setCounterStore(undefined);
  resetMemoryBudget();
});

describe('global daily AI cap', () => {
  it('defaults to 40 and is configurable by AI_DAILY_CAP', () => {
    expect(dailyCap({})).toBe(40);
    expect(dailyCap({ AI_DAILY_CAP: '5' })).toBe(5);
    expect(dailyCap({ AI_DAILY_CAP: '0' })).toBe(0);
    expect(dailyCap({ AI_DAILY_CAP: 'abc' })).toBe(40);
    expect(dailyCap({ AI_DAILY_CAP: '-3' })).toBe(40);
  });

  it('allows exactly 40 calls per UTC day, then blocks, then resets the next day', async () => {
    const day1 = Date.UTC(2026, 11, 3, 23, 0);
    for (let i = 1; i <= 40; i++) expect((await reserveDailyAiCall('t', day1)).ok).toBe(true);
    const blocked = await reserveDailyAiCall('t', day1);
    expect(blocked).toMatchObject({ ok: false, cap: 40, store: 'memory' });
    expect(blocked.reason).toMatch(/40 AI calls per UTC day/);
    expect((await reserveDailyAiCall('t', Date.UTC(2026, 11, 4, 0, 1))).ok).toBe(true);
  });

  it('handler stops calling Anthropic once the cap is hit and returns the reason (client falls back offline)', async () => {
    process.env.AI_DAILY_CAP = '2';
    const client = okClient();
    expect((await handleAnalyze(body, client as never)).status).toBe(200);
    expect((await handleAnalyze(body, client as never)).status).toBe(200);
    const r = await handleAnalyze(body, client as never);
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ limit: 'daily' });
    expect((r.body as { error: string }).error).toMatch(/Daily AI budget .* Showing offline rules/);
    expect(client.messages.create).toHaveBeenCalledTimes(2);
  });

  it('AI_DAILY_CAP=0 switches AI off without calling Anthropic', async () => {
    process.env.AI_DAILY_CAP = '0';
    const client = okClient();
    const r = await handleAnalyze(body, client as never);
    expect(r.status).toBe(429);
    expect((r.body as { error: string }).error).toMatch(/switched off/);
    expect(client.messages.create).not.toHaveBeenCalled();
  });

  it('invalid requests do not consume budget', async () => {
    process.env.AI_DAILY_CAP = '1';
    for (let i = 0; i < 5; i++) expect((await handleAnalyze({ clauses: [] }, okClient() as never)).status).toBe(400);
    expect((await handleAnalyze(body, okClient() as never)).status).toBe(200);
  });

  it('uses an injected external store when provided (shared across instances)', async () => {
    let shared = 0;
    const store: CounterStore = { incr: vi.fn(async () => ++shared) };
    setCounterStore(store);
    process.env.AI_DAILY_CAP = '3';
    shared = 3; // another instance already used today's budget
    const d = await reserveDailyAiCall('t');
    expect(d).toMatchObject({ ok: false, store: 'external', used: 4 });
  });

  it('falls back to the in-memory counter if the external store fails', async () => {
    setCounterStore({ incr: async () => Promise.reject(new Error('down')) });
    process.env.AI_DAILY_CAP = '1';
    expect(await reserveDailyAiCall('t')).toMatchObject({ ok: true, store: 'memory' });
    expect(await reserveDailyAiCall('t')).toMatchObject({ ok: false, store: 'memory' });
  });

  it('talks to Upstash / Vercel KV REST with INCR + EXPIRE', async () => {
    expect(restStoreFromEnv({})).toBeNull();
    const fake = vi.fn(async () => new Response(JSON.stringify([{ result: 7 }, { result: 1 }]), { status: 200 }));
    const store = restStoreFromEnv({ KV_REST_API_URL: 'https://kv.example/', KV_REST_API_TOKEN: 't0k' }, fake as unknown as typeof fetch)!;
    expect(await store.incr('k', 60)).toBe(7);
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://kv.example/pipeline');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer t0k');
    expect(JSON.parse(init.body as string)).toEqual([['INCR', 'k'], ['EXPIRE', 'k', '60']]);
  });
});
