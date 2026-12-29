import { describe, expect, it } from 'vitest';
import { buildInsightCharts } from './insights';
import { PlannerData, PlannerRecord } from './model';
import { SLEEP_ID, wakeDateFor } from './sleep';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-29';
const profile = { name: 'Test', currency: 'INR', theme: 'light' } as const;
const night = (date: string, sleep: string, wake: string): PlannerRecord => ({ id: `n-${date}`, collectionId: SLEEP_ID, created: date, values: { date, sleep, wake, note: '' } });
const sleepCards = (data: PlannerData) => data.blocks.filter((b) => b.pageId === 'p-insights' && b.type === 'insights' && b.settings['card'] === 'sleep');

describe('sleep insights', () => {
  it('sums up the last 14 wake-up dates against the Fitness targets', () => {
    const data = starterPlanner(profile, false, today);
    data.records.push(
      night('2026-12-29', '00:30', '08:15'), // late both, 7h 45m
      night('2026-12-28', '22:30', '06:00'), // on target, 7h 30m
      night('2026-12-27', '23:30', '06:30'), // late bedtime, 7h
      night('2026-12-26', '01:00', '07:00'), // late bedtime, 6h
      night('2026-12-20', '23:00', ''), // bedtime only
      night('2026-12-10', '22:00', '05:00'), // 14 days before: 7h
      night('2026-11-30', '22:00', '06:00'), // too old
    );
    const s = buildInsightCharts(data, today, 'month').sleep;
    expect(s).toMatchObject({ hasList: true, logged: 5, average: '7h 4m', lateSleeps: 3, lateWakes: 1, shortNights: 1, onTarget: 1, bedtime: '23:00', wakeTime: '07:30', pageId: 'p-fitness' });
    expect(s.change).toBe(4);
    expect(s.averageBedtime).toBe('23:42');
    expect(s.averageWake).toBe('06:56');
    expect(s.hours.series[0].values.at(-1)).toBe(7.8);
    expect(s.hours.series[0].values.at(-4)).toBe(6);
  });

  it('uses the targets set on the sleep card', () => {
    const data = starterPlanner(profile, false, today);
    const card = data.blocks.find((b) => b.type === 'sleep')!;
    card.settings = { ...card.settings, bedtime: '00:45', wakeTime: '08:30' };
    data.records.push(night(today, '00:30', '08:15'));
    expect(buildInsightCharts(data, today, 'week').sleep).toMatchObject({ lateSleeps: 0, lateWakes: 0, onTarget: 1 });
  });

  it('is empty when nothing is logged', () => {
    const s = buildInsightCharts(starterPlanner(profile, false, today), today, 'day').sleep;
    expect(s).toMatchObject({ hasList: true, logged: 0, average: 'Not logged', change: null, averageBedtime: '—' });
  });

  it('is part of a new Insights page and added once to older planners, after mood and energy', () => {
    const fresh = starterPlanner(profile, false, today);
    expect(sleepCards(fresh)).toHaveLength(1);
    expect(upgradePlanner(fresh)).toEqual(upgradePlanner(upgradePlanner(fresh)));

    let next = 0;
    const old: PlannerData = {
      ...fresh,
      blocks: fresh.blocks.filter((b) => !(b.type === 'insights' && b.settings['card'] === 'sleep'))
        .map((b) => (b.type === 'sleep' ? { ...b, settings: { bedtime: '23:00', wakeTime: '07:30' } } : b))
        .map((b) => (b.pageId === 'p-insights' ? { ...b, order: next++ } : b)),
    };
    const upgraded = upgradePlanner(old);
    const page = upgraded.blocks.filter((b) => b.pageId === 'p-insights').sort((a, b) => a.order - b.order);
    const at = page.findIndex((b) => b.settings['card'] === 'sleep');
    expect(page[at - 1].settings['card']).toBe('check-in');
    expect(page.map((b) => b.order)).toEqual(page.map((_, i) => i));
    expect(upgradePlanner(upgraded)).toEqual(upgraded);

    const removed = { ...upgraded, blocks: upgraded.blocks.filter((b) => !(b.type === 'insights' && b.settings['card'] === 'sleep')) };
    expect(sleepCards(upgradePlanner(removed))).toHaveLength(0);
  });

  it('compares energy and mood after rested and short nights', () => {
    const data = starterPlanner(profile, false, today);
    const day = (date: string, mood: string, energy: number) => ({ id: `d-${date}`, collectionId: 'c-daily', created: date, values: { date, mood, energy, water: 0 } });
    data.records.push(
      night('2026-12-29', '23:00', '07:00'), day('2026-12-29', 'Great', 5),
      night('2026-12-28', '22:30', '06:30'), day('2026-12-28', 'Good', 4),
      night('2026-12-27', '01:00', '06:00'), day('2026-12-27', 'Low', 2),
      night('2026-12-26', '00:30', '06:30'), day('2026-12-26', 'Good', 3),
    );
    expect(buildInsightCharts(data, today, 'month').sleep.compare).toEqual({
      rested: { nights: 2, energy: 4.5, goodMood: 100 },
      short: { nights: 2, energy: 2.5, goodMood: 50 },
    });
  });

  it('shows no comparison until both kinds of night have a mood or energy', () => {
    const data = starterPlanner(profile, false, today);
    data.records.push(night(today, '23:00', '07:00'), { id: 'd', collectionId: 'c-daily', created: today, values: { date: today, mood: 'Good', energy: 4, water: 0 } });
    expect(buildInsightCharts(data, today, 'month').sleep.compare).toBe(null);
  });

  it('puts an evening bedtime on tomorrow and an after-midnight one on today', () => {
    expect(wakeDateFor('sleep', new Date(2026, 11, 29, 23, 40))).toBe('2026-12-30');
    expect(wakeDateFor('sleep', new Date(2026, 11, 30, 0, 30))).toBe('2026-12-30');
    expect(wakeDateFor('wake', new Date(2026, 11, 30, 7, 10))).toBe('2026-12-30');
  });
});
