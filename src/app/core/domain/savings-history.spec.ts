import { describe, expect, it } from 'vitest';
import { PlannerData } from './model';
import { SAVINGS_HISTORY_ID, SAVINGS_ID, savingsTrend, withSavingsSnapshot } from './savings';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-29';
const profile = { name: 'T', currency: 'INR', theme: 'light' } as const;
const history = (data: PlannerData) => data.records.filter((r) => r.collectionId === SAVINGS_HISTORY_ID);

describe('savings history', () => {
  it('keeps one row per month equal to the current total, and changes nothing when it already matches', () => {
    const data = starterPlanner(profile, false, today);
    expect(withSavingsSnapshot(data, today)).toBe(data);
    data.records.push({ id: 'a', collectionId: SAVINGS_ID, created: today, values: { title: 'FD', amount: 100000, invested: 90000 } });
    const first = withSavingsSnapshot(data, today);
    expect(history(first)).toHaveLength(1);
    expect(history(first)[0].values).toMatchObject({ date: '2026-12-01', total: 100000, invested: 90000 });
    expect(withSavingsSnapshot(first, today)).toBe(first);
    const edited = { ...first, records: first.records.map((r) => (r.id === 'a' ? { ...r, values: { ...r.values, amount: 120000 } } : r)) };
    const second = withSavingsSnapshot(edited, today);
    expect(history(second)).toHaveLength(1);
    expect(history(second)[0].values['total']).toBe(120000);
    expect(history(withSavingsSnapshot(second, '2027-01-03')).map((r) => r.values['date'])).toEqual(['2026-12-01', '2027-01-01']);
  });

  it('shows the last 12 months and the change since the latest earlier month', () => {
    const rows = [['2025-11-01', 1], ['2026-10-01', 500], ['2026-11-01', 700], ['2026-12-01', 650]].map(([date, total], i) => ({ id: String(i), collectionId: SAVINGS_HISTORY_ID, created: today, values: { date, total } }));
    const t = savingsTrend(rows, today);
    expect(t.points).toBe(3);
    expect(t.chart.series[0].values).toEqual([500, 700, 650]);
    expect(t.change).toBe(-50);
    expect(t.since).toBe('Nov');
    expect(savingsTrend(rows.slice(-1), today).change).toBe(null);
  });

  it('sample planners start with six months, and older planners get the list once', () => {
    const sample = starterPlanner(profile, true, today);
    expect(history(sample)).toHaveLength(6);
    expect(withSavingsSnapshot(sample, today)).toBe(sample);
    const old = { ...sample, collections: sample.collections.filter((c) => c.id !== SAVINGS_HISTORY_ID), records: sample.records.filter((r) => r.collectionId !== SAVINGS_HISTORY_ID) };
    const upgraded = upgradePlanner(old);
    expect(upgraded.collections.filter((c) => c.id === SAVINGS_HISTORY_ID)).toHaveLength(1);
    expect(upgradePlanner(upgraded)).toEqual(upgraded);
  });
});
