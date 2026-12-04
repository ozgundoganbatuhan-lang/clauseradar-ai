import { describe, expect, it, vi } from 'vitest';
import { handleAnalyze, rateLimited, validate } from '../server/analyze';

const body = { you: null, other: null, clauses: [{ id: '1.1', heading: 'H', text: 'The Customer shall pay within 90 days.' }], ruleFindings: [] };
const reply = (text: string, stop_reason = 'end_turn') => ({ messages: { create: vi.fn().mockResolvedValue({ model: 'claude-haiku-5-5', stop_reason, content: [{ type: 'text', text }] }) } });

describe('/api/analyze handler', () => {
  it('validates the request', () => {
    expect(validate(null)).toMatch(/JSON object/);
    expect(validate({ clauses: [] })).toMatch(/clauses/);
    expect(validate({ clauses: [{ id: '1', heading: '', text: 'x'.repeat(130_000) }], ruleFindings: [] })).toMatch(/too long/);
  });
  it('calls Claude Haiku 5.5 with structured output and returns parsed JSON', async () => {
    const client = reply(JSON.stringify({ summary: 's', findings: [], negotiationEmail: 'e' }));
    const r = await handleAnalyze(body, client as never);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ model: 'claude-haiku-5-5', summary: 's' });
    const args = client.messages.create.mock.calls[0][0];
    expect(args.model).toBe('claude-haiku-5-5');
    expect(args.output_config.format.type).toBe('json_schema');
  });
  it('maps refusals and malformed output to errors (client falls back offline)', async () => {
    expect((await handleAnalyze(body, reply('{}', 'refusal') as never)).status).toBe(502);
    expect((await handleAnalyze(body, reply('not json') as never)).status).toBe(502);
  });
  it('returns 503 when no API key is configured', async () => {
    const env = { ...process.env };
    delete process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY_FILE = '/nonexistent/key';
    try {
      expect((await handleAnalyze(body)).status).toBe(503);
    } finally {
      process.env = env;
    }
  });
  it('rate-limits a public IP but never local runs', () => {
    for (let i = 0; i < 3; i++) expect(rateLimited('1.2.3.4', 3)).toBe(false);
    expect(rateLimited('1.2.3.4', 3)).toBe(true);
    for (let i = 0; i < 10; i++) expect(rateLimited('local', 3)).toBe(false);
  });
});
