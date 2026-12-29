import assert from 'node:assert/strict';
import test from 'node:test';
import { createHydraaTodayHandler } from '../netlify/lib/hydraa-today.mjs';

const origin = 'https://test--jangililifeplanner.netlify.app';
const now = Date.parse('2026-12-28T20:00:00Z'); // Dec 29 in India
const date = '2026-12-29';
const id = 'a0000000-0000-4000-8000-000000000000';
const payload = { id, date, timestamp: now, amount: 125, drinkType: 'lime-water' };
const env = { HYDRAA_SCRIPT_URL: 'https://script.google.com/macros/s/demo/exec', HYDRAA_SYNC_KEY: 'test-only-key' };
const get = (host = origin) => new Request(`${host}/api/hydraa/today`);
const post = (body, from = origin) => new Request(`${origin}/api/hydraa/today`, { method: 'POST', headers: { 'content-type': 'application/json', origin: from }, body: JSON.stringify(body) });
function fixture(overrides = {}) {
  const state = { dailyGoal: 2500, dailyGoals: [{ date: '2026-12-20', goal: 2400 }, { date: '2026-12-30', goal: 3000 }],
    customDrinks: [{ id: 'lime-water', label: 'Lime water' }], records: [
      { date, type: 'drink', drinkType: 'milk', amount: 200 }, { date, type: 'drink', drinkType: 'water', amount: 250 },
      { date, type: 'skip', amount: 500 }, { date: '2026-12-28', type: 'drink', drinkType: 'juice', amount: 400 },
    ] };
  const writes = [];
  const calls = [];
  let loseReply = false;
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    if (init.method === 'POST') {
      const body = JSON.parse(init.body.get('payload'));
      assert.deepEqual(Object.keys(body).sort(), ['action', 'key', 'ops']);
      assert.equal(body.key, env.HYDRAA_SYNC_KEY);
      assert.equal(body.action, 'applyOps');
      const [op] = body.ops;
      assert.equal(body.ops.length, 1);
      assert.equal(op.op, 'upsert');
      writes.push(op.record);
      state.records = [...state.records.filter((r) => r.id !== op.record.id), op.record];
      if (loseReply) throw new Error('lost response');
    }
    return Response.json({ ok: true, keyConfigured: true, state });
  };
  const handler = createHydraaTodayHandler({ env, signedIn: async () => ({}), now: () => now, fetcher, ...overrides });
  return { state, writes, calls, handler, loseReply: () => { loseReply = true; } };
}

test('today is in Hydraa timezone; all drink types count and only a summary is returned', async () => {
  const { handler } = fixture();
  const reply = await handler(get());
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  const result = await reply.json();
  assert.deepEqual([result.date, result.totalMl, result.waterMl, result.goalMl, result.glassMl], [date, 450, 250, 2400, 250]);
  assert.ok(result.drinks.some((d) => d.value === 'lime-water'));
  assert.ok(!('records' in result));
  assert.ok(!JSON.stringify(result).includes(env.HYDRAA_SYNC_KEY));
});

test('writes one drink at a time; a lost reply and retry do not add a duplicate', async () => {
  const { handler, writes, loseReply } = fixture();
  loseReply();
  assert.equal((await handler(post(payload))).status, 502);
  const result = await (await handler(post(payload))).json();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, `planner-${id}`);
  assert.equal(writes[0].drinkType, 'lime-water');
  assert.equal(result.totalMl, 575);
  assert.equal(result.waterMl, 250);
  assert.equal((await handler(post({ ...payload, amount: 100 }))).status, 409);
});

test('250 ml quick water increments both totals and leaves the goal unchanged', async () => {
  const { handler } = fixture();
  const result = await (await handler(post({ ...payload, amount: 250, drinkType: 'water' }))).json();
  assert.deepEqual([result.totalMl, result.waterMl, result.goalMl], [700, 500, 2400]);
});

test('rejects invalid amounts, unknown types, unsupported origins and guests', async () => {
  const { handler, writes, calls } = fixture();
  assert.equal((await handler(get('https://jangililifeplanner.netlify.app'))).status, 404);
  assert.equal((await handler(post(payload, 'https://other.example'))).status, 403);
  assert.equal((await fixture({ signedIn: async () => null }).handler(get())).status, 401);
  assert.equal((await handler(post({ ...payload, amount: 2001 }))).status, 400);
  assert.equal((await handler(post({ ...payload, date: '2026-12-28' }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await handler(post({ ...payload, drinkType: 'unknown' }))).status, 400);
  assert.equal(writes.length, 0);
});

test('fails closed for missing settings, unprotected upstream or an unexpected redirect', async () => {
  assert.equal((await fixture({ env: {} }).handler(post(payload))).status, 503);
  assert.equal((await fixture({ fetcher: async () => Response.json({ ok: true, keyConfigured: false, state: { records: [] } }) }).handler(post(payload))).status, 502);
  let calls = 0;
  const fetcher = async () => { calls++; return Response.redirect('https://other.example/macros/echo', 302); };
  assert.equal((await fixture({ fetcher }).handler(get())).status, 502);
  assert.equal(calls, 1);
});
