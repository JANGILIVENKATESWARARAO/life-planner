import { describe, expect, it } from 'vitest';
import { buildInsightCharts } from './insights';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-25';
const profile = { name: 'Test', currency: 'INR', theme: 'light' } as const;

describe('daily check-in insights', () => {
  it('shows logged moods and energy for the same days and leaves missing moods blank', () => {
    const data = starterPlanner(profile, false, today);
    data.records.push({ id: 'check-in', collectionId: 'c-daily', created: today, values: { date: today, mood: 'Hard', energy: 3 } });
    const charts = buildInsightCharts(data, today, 'month');
    expect(charts.moods).toHaveLength(14);
    expect(charts.moods.at(-2)?.mood).toBe('');
    expect(charts.moods.at(-1)).toMatchObject({ date: today, mood: 'Hard', icon: 'mood-hard' });
    expect(charts.energy.series[0].values.at(-1)).toBe(3);
  });

  it('upgrades saved planners without changing existing daily records or the page ID', () => {
    const data = starterPlanner(profile, true, today);
    const page = data.pages.find((p) => p.id === 'p-hydra')!;
    page.title = 'Hydra';
    const mood = data.collections.find((c) => c.id === 'c-daily')!.fields.find((field) => field.id === 'mood')!;
    mood.options = ['Low', 'Okay', 'Good', 'Great'];
    const upgraded = upgradePlanner(data);
    expect(upgraded.pages.find((p) => p.id === page.id)?.title).toBe('Hydraa');
    expect(upgraded.collections.find((c) => c.id === 'c-daily')!.fields.find((field) => field.id === 'mood')!.options).toEqual(['Hard', 'Low', 'Okay', 'Good', 'Great']);
    expect(upgraded.records).toEqual(data.records);
    expect(upgradePlanner(upgraded)).toEqual(upgraded);
  });
});
