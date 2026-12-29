const TEST_ORIGIN = 'https://test--jangililifeplanner.netlify.app';
const GLASS_ML = 250;
const BUILT_INS = new Map([['water', 'Water'], ['milk', 'Milk'], ['caffeine', 'Caffeine'], ['soda', 'Soda'], ['juice', 'Juice']]);
const TYPE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const positive = (x) => Number.isFinite(x) && x > 0;
const list = (x) => Array.isArray(x) ? x : [];

function reply(status, body) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

function localParts(timestamp, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(timestamp);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}:${get('second')}` };
}

function options(state) {
  const drinks = new Map(BUILT_INS);
  for (const drink of list(state.customDrinks)) {
    if (typeof drink?.id === 'string' && TYPE.test(drink.id) && !drinks.has(drink.id) && typeof drink.label === 'string' && drink.label.trim()) {
      drinks.set(drink.id, drink.label.trim().slice(0, 24));
    }
  }
  return drinks;
}

function summary(state, date) {
  let goal = null;
  for (const g of list(state.dailyGoals)) {
    if (typeof g?.date === 'string' && DATE.test(g.date) && positive(g.goal) && g.date <= date && (!goal || g.date > goal.date)) goal = g;
  }
  const byType = new Map();
  for (const r of list(state.records)) {
    if (r?.date !== date || r.type !== 'drink' || !positive(r.amount)) continue;
    const key = r.drinkType;
    byType.set(key, (byType.get(key) ?? 0) + r.amount);
  }
  const drinks = options(state);
  return {
    date, glassMl: GLASS_ML, goalMl: goal?.goal ?? (positive(state.dailyGoal) ? state.dailyGoal : 2500),
    totalMl: [...byType.values()].reduce((sum, n) => sum + n, 0),
    waterMl: byType.get('water') ?? 0,
    drinks: [...drinks].map(([value, label]) => ({ value, label })),
  };
}

function makeUpstream(env, fetcher) {
  const key = env.HYDRAA_SYNC_KEY?.trim();
  if (!key) return null;
  let url;
  try { url = new URL(env.HYDRAA_SCRIPT_URL ?? ''); } catch { return null; }
  if (url.origin !== 'https://script.google.com' || url.username || url.password || url.search || url.hash || !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)) return null;

  async function call(action, ops) {
    const target = new URL(url.href);
    const signal = AbortSignal.timeout(10_000);
    const init = { cache: 'no-store', redirect: 'manual', signal };
    if (action === 'getState') {
      target.searchParams.set('action', action);
      target.searchParams.set('key', key);
    } else {
      init.method = 'POST';
      init.body = new URLSearchParams({ payload: JSON.stringify({ action, key, ops }) });
    }
    let response = await fetcher(target, init);
    if ([302, 303].includes(response.status)) {
      const redirect = new URL(response.headers.get('location') ?? '', target);
      if (redirect.origin !== 'https://script.googleusercontent.com' || redirect.username || redirect.password || redirect.pathname !== '/macros/echo') throw new Error('Unexpected Hydraa redirect');
      // Fetch the result only. Never forward the original key or POST body.
      response = await fetcher(redirect, { cache: 'no-store', redirect: 'error', signal });
    }
    if (!response.ok) throw new Error('Hydraa unavailable');
    const result = await response.json();
    if (result?.ok !== true || result?.keyConfigured !== true || !Array.isArray(result?.state?.records)) throw new Error('Hydraa unavailable');
    return result.state;
  }
  return { read: () => call('getState'), add: (record) => call('applyOps', [{ op: 'upsert', record }]) };
}

async function readDrink(request) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json' || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || Object.keys(body).length !== 5 || typeof body.id !== 'string' || !ID.test(body.id) ||
        typeof body.drinkType !== 'string' || !TYPE.test(body.drinkType) || !Number.isInteger(body.amount) || body.amount < 1 || body.amount > 2000 ||
        !Number.isSafeInteger(body.timestamp) || typeof body.date !== 'string' || !DATE.test(body.date)) return null;
    return body;
  } catch { return null; } finally { reader.releaseLock(); }
}

export function createHydraaTodayHandler({ env, signedIn, fetcher = fetch, now = Date.now }) {
  return async (request) => {
    if (new URL(request.url).origin !== TEST_ORIGIN) return reply(404, { error: 'Not found.' });
    if (!['GET', 'POST'].includes(request.method)) return reply(405, { error: 'Not allowed.' });
    const origin = request.headers.get('origin');
    if ((origin && origin !== TEST_ORIGIN) || (request.method === 'POST' && origin !== TEST_ORIGIN)) return reply(403, { error: 'Not allowed.' });
    try {
      if (!(await signedIn(request))) return reply(401, { error: 'Sign in to Life Planner again.' });
      const upstream = makeUpstream(env, fetcher);
      if (!upstream) return reply(503, { error: 'Hydraa is not set up on this branch yet.' });
      const timeZone = env.HYDRAA_TIME_ZONE || 'Asia/Kolkata';
      const time = now();
      const { date } = localParts(time, timeZone);
      if (request.method === 'GET') return reply(200, summary(await upstream.read(), date));
      const drink = await readDrink(request);
      if (!drink || Math.abs(time - drink.timestamp) > 48 * 60 * 60_000 || localParts(drink.timestamp, timeZone).date !== drink.date) {
        return reply(400, { error: 'This drink no longer matches the day shown. Refresh and try again.' });
      }
      const state = await upstream.read();
      const id = `planner-${drink.id.toLowerCase()}`;
      const existing = state.records.find((r) => r?.id === id);
      if (existing) {
        if (existing.date !== drink.date || existing.drinkType !== drink.drinkType || existing.amount !== drink.amount) return reply(409, { error: 'This entry already exists with different details. Refresh Hydraa.' });
        return reply(200, summary(state, date));
      }
      if (drink.date !== date) return reply(400, { error: 'The day changed. Refresh before adding a new drink.' });
      if (!options(state).has(drink.drinkType)) return reply(400, { error: 'That drink is no longer on the Hydraa list. Refresh and try again.' });
      const current = summary(state, date);
      const record = { id, ...localParts(drink.timestamp, timeZone), timestamp: drink.timestamp, amount: drink.amount, drinkType: drink.drinkType,
        type: 'drink', source: 'manual', dailyGoal: current.goalMl, dailyWaterTotal: current.waterMl + (drink.drinkType === 'water' ? drink.amount : 0) };
      const saved = await upstream.add(record);
      if (!saved.records.some((r) => r?.id === id && r.date === date && r.drinkType === drink.drinkType && r.amount === drink.amount)) throw new Error('Drink not confirmed');
      return reply(200, summary(saved, date));
    } catch {
      return reply(502, { error: 'Could not confirm with Hydraa. Try again.' });
    }
  };
}
