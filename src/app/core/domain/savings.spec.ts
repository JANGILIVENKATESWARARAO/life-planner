import { describe, expect, it } from 'vitest';
import { spendingLists } from './insights';
import { PlannerData, PlannerRecord } from './model';
import { SAVINGS_ID, SAVINGS_INSTALLMENT_FIELDS, maturesText, savingsCollection, summarizeSavings } from './savings';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-29';
const profile = { name: 'Test', currency: 'INR', theme: 'light' } as const;
const list = savingsCollection();
const fields = Object.fromEntries(list.fields.map((f) => [f.id, f]));
const row = (id: string, values: PlannerRecord['values']): PlannerRecord => ({ id, collectionId: SAVINGS_ID, created: today, values });

describe('savings summary', () => {
  const records = [
    row('a', { title: 'Salary account', type: 'Bank account', place: 'SBI', amount: 50000, date: '2026-12-20' }),
    row('b', { title: 'FD', type: 'FD', place: 'sbi ', amount: 105000, invested: 100000, maturity: '2027-01-10', date: '2026-12-28' }),
    row('c', { title: 'SIP', type: 'SIP / Mutual fund', place: 'Groww', amount: 45000, invested: 50000, maturity: '2027-12-01' }),
    row('d', { title: 'Cash', type: '', place: '', amount: 0 }),
  ];
  const s = summarizeSavings(records, list, {
    value: fields['amount'], invested: fields['invested'], type: fields['type'], place: fields['place'], maturity: fields['maturity'], updated: fields['date'],
  }, today);

  it('adds every row, with no date range', () => {
    expect(s.total).toBe(200000);
    expect(s.count).toBe(4);
    expect(s.updated).toBe('2026-12-28');
  });

  it('splits by type with stable colours and by bank ignoring case and spaces', () => {
    expect(s.byType.map((g) => [g.label, g.share])).toEqual([['FD', 53], ['Bank account', 25], ['SIP / Mutual fund', 23], ['No type', 0]]);
    expect(s.byType[0].colour).toBe(1);
    expect(s.byPlace[0]).toMatchObject({ label: 'SBI', amount: 155000, count: 2 });
    expect(s.byPlace.at(-1)?.label).toBe('Not set');
  });

  it('opens a bank into its types and each FD or RD under them', () => {
    const many = summarizeSavings([
      row('h1', { title: 'HDFC savings', type: 'Bank account', place: 'HDFC', amount: 40000 }),
      row('h2', { title: 'FD 1 year', type: 'FD', place: 'HDFC', amount: 100000, maturity: '2027-06-30' }),
      row('h3', { title: 'FD tax saver', type: 'FD', place: 'hdfc', amount: 150000 }),
      row('h4', { title: 'RD monthly', type: 'RD', place: 'HDFC', amount: 30000 }),
      row('s1', { title: 'SBI FD', type: 'FD', place: 'SBI', amount: 20000 }),
    ], list, { value: fields['amount'], type: fields['type'], place: fields['place'], maturity: fields['maturity'] }, today);
    const hdfc = many.byPlace[0];
    expect(hdfc).toMatchObject({ label: 'HDFC', amount: 320000, count: 4 });
    expect(hdfc.parts?.map((p) => [p.label, p.amount, p.count])).toEqual([['FD', 250000, 2], ['Bank account', 40000, 1], ['RD', 30000, 1]]);
    expect(hdfc.parts?.[0].items.map((i) => i.title)).toEqual(['FD tax saver', 'FD 1 year']);
    expect(hdfc.parts?.[0].items[1].maturity).toBe('2027-06-30');
    expect(hdfc.parts?.[0].share).toBe(78);
    expect(hdfc.parts?.[0].colour).toBe(1);
    expect(many.byPlace[1].parts?.map((p) => p.label)).toEqual(['FD']);
    const fd = many.byType.find((group) => group.label === 'FD');
    expect(fd?.amount).toBe(270000);
    expect(fd?.parts?.map((bank) => [bank.label, bank.amount, bank.items.map((item) => item.id)])).toEqual([
      ['HDFC', 250000, ['h3', 'h2']], ['SBI', 20000, ['s1']],
    ]);
    expect(s.byType.find((group) => group.label === 'No type')?.parts?.[0].label).toBe('Not set');
  });

  it('shows gain against invested and FDs maturing in the next 90 days', () => {
    expect(s.invested).toBe(150000);
    expect(s.gain).toBe(0);
    expect(s.gainPercent).toBe(0);
    expect(s.maturing.map((m) => [m.id, m.days])).toEqual([['b', 12]]);
    expect([maturesText(0), maturesText(1), maturesText(12)]).toEqual(['today', 'tomorrow', 'in 12 days']);
  });

  it('works without a list', () => {
    expect(summarizeSavings([], undefined, {}, today)).toMatchObject({ total: 0, count: 0, byType: [], gainPercent: null, updated: '' });
  });
});

describe('savings installments', () => {
  const schedule = (today: string, values: PlannerRecord['values']) => summarizeSavings(
    [row('rd', { title: 'Monthly RD', place: 'HDFC', type: 'RD', amount: 10000, installmentAmount: 2000, ...values })],
    list, { value: fields['amount'], maturity: fields['maturity'], place: fields['place'] }, today,
  );

  it('repeats on the 3rd through maturity, including an installment due on maturity day', () => {
    const s = schedule('2027-01-02', { installmentDay: 3, maturity: '2027-03-03' });
    expect(s.installments.map((i) => [i.date, i.amount])).toEqual([
      ['2027-01-03', 2000], ['2027-02-03', 2000], ['2027-03-03', 2000],
    ]);
    expect(s.total).toBe(10000);
  });

  it('uses the last day of a short month, respects start and end, then returns to the chosen day', () => {
    const s = schedule('2027-01-01', { installmentDay: 31, installmentStart: '2027-02-01', installmentEnd: '2027-03-31', maturity: '2027-04-30' });
    expect(s.installments.map((i) => i.date)).toEqual(['2027-02-28', '2027-03-31']);
  });

  it('stops at maturity even if the end date is later, and skips an invalid or incomplete schedule', () => {
    expect(schedule('2027-01-03', { installmentDay: 3, maturity: '2027-02-02', installmentEnd: '2027-03-03' }).installments.map((i) => i.date)).toEqual(['2027-01-03']);
    expect(schedule('2027-01-03', { installmentDay: 32, maturity: '2027-04-01' }).installments).toEqual([]);
    expect(schedule('2027-01-03', { installmentDay: 3 }).installments).toEqual([]);
    expect(schedule('2027-01-03', { installmentDay: 3, maturity: '2026-12-31' }).installments).toEqual([]);
    expect(schedule('2027-01-03', { installmentDay: 3, installmentEnd: '2027-12-31' }).installments.map((i) => i.date)).toEqual(['2027-01-03', '2027-02-03', '2027-03-03', '2027-04-03']);
  });

  it('adds editable fields once to an existing savings list without changing its records', () => {
    const data = starterPlanner(profile, true, today);
    const ids = SAVINGS_INSTALLMENT_FIELDS.map((f) => f.id);
    const old = { ...data, collections: data.collections.map((c) => c.id === SAVINGS_ID
      ? { ...c, fields: c.fields.filter((f) => !ids.includes(f.id)) }
      : c) };
    const upgraded = upgradePlanner(old);
    expect(upgraded.collections.find((c) => c.id === SAVINGS_ID)?.fields.filter((f) => ids.includes(f.id)).map((f) => f.id)).toEqual(ids);
    expect(upgraded.records).toEqual(old.records);
    expect(upgradePlanner(upgraded)).toEqual(upgraded);
  });
});

describe('savings on the Money page', () => {
  it('is part of a new planner and never counts as spending', () => {
    const data = starterPlanner(profile, true, today);
    expect(data.collections.some((c) => c.id === SAVINGS_ID)).toBe(true);
    expect(data.blocks.filter((b) => b.pageId === 'p-money' && b.type === 'savings')).toHaveLength(1);
    expect(spendingLists(data).some((c) => c.id === SAVINGS_ID)).toBe(false);
  });

  it('is added once to older planners, after the top row, without touching other data', () => {
    const fresh = starterPlanner(profile, true, today);
    let next = 0;
    const old: PlannerData = {
      ...fresh,
      collections: fresh.collections.filter((c) => c.id !== SAVINGS_ID),
      records: fresh.records.filter((r) => r.collectionId !== SAVINGS_ID),
      blocks: fresh.blocks.filter((b) => b.type !== 'savings').map((b) => (b.pageId === 'p-money' ? { ...b, order: next++ } : b)),
    };
    const upgraded = upgradePlanner(old);
    const money = upgraded.blocks.filter((b) => b.pageId === 'p-money').sort((a, b) => a.order - b.order);
    expect(money.findIndex((b) => b.type === 'savings')).toBe(4);
    expect(money.map((b) => b.order)).toEqual(money.map((_, i) => i));
    expect(upgraded.records).toEqual(old.records);
    expect(upgradePlanner(upgraded)).toEqual(upgraded);
  });

  it('is not added back when you removed the card, or when there is no Money page', () => {
    const fresh = starterPlanner(profile, false, today);
    const noCard = { ...fresh, blocks: fresh.blocks.filter((b) => b.type !== 'savings') };
    expect(upgradePlanner(noCard).blocks.some((b) => b.type === 'savings')).toBe(false);
    const noMoney: PlannerData = { ...fresh, collections: fresh.collections.filter((c) => c.id !== SAVINGS_ID), pages: fresh.pages.filter((p) => p.id !== 'p-money'), blocks: fresh.blocks.filter((b) => b.pageId !== 'p-money') };
    expect(upgradePlanner(noMoney).collections.some((c) => c.id === SAVINGS_ID)).toBe(false);
  });
});
