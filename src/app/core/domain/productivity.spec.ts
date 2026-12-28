import { describe, expect, it } from 'vitest';
import { buildFocusStats, buildKaizen, kaizenFocusMinutes, kaizenPrompt, phaseMinutes } from './productivity';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-25';
const profile = { name: 'Test', currency: 'INR', theme: 'light' } as const;

describe('productivity', () => {
  it('works out focus minutes, streak and quality from saved sessions', () => {
    const stats = buildFocusStats(starterPlanner(profile, true, today), today);
    expect(stats.todayMinutes).toBe(25);
    expect(stats.todaySessions).toBe(1);
    expect(stats.streak).toBe(5);
    expect(stats.weekMinutes).toBe(216);
    expect(stats.averageRating).toBe(3.7);
    expect(stats.week.series[0].values.at(-1)).toBe(25);
  });

  it('compares equal seven-day windows and ignores future sessions', () => {
    const data = starterPlanner(profile, false, today);
    data.records = [
      ['2026-12-11', 99], ['2026-12-12', 10], ['2026-12-18', 20],
      ['2026-12-19', 25], ['2026-12-25', 25], ['2026-12-26', 99],
    ].map(([date, minutes], i) => ({
      id: `session-${i}`, collectionId: 'c-focus', created: String(date),
      values: { date, minutes, result: 'Completed' },
    }));
    expect(buildFocusStats(data, today)).toMatchObject({
      weekMinutes: 50, previousWeekMinutes: 30, activeDays: 2,
      bestDay: { label: 'Fri', minutes: 25 },
    });
    expect(buildFocusStats({ ...data, records: [] }, today)).toMatchObject({
      weekMinutes: 0, previousWeekMinutes: 0, activeDays: 0, bestDay: null,
    });
  });

  it('counts Kaizen days, streak and the 1% compound', () => {
    const k = buildKaizen(starterPlanner(profile, true, today), today);
    expect(k.today).toHaveLength(1);
    expect(k.streak).toBe(2);
    expect(k.betterDays).toBe(2);
    expect(k.compound).toBe(1.02);
    expect(k.last7.map((d) => d.done)).toEqual([false, false, false, false, true, true, false]);
  });

  it('picks phase lengths for each technique', () => {
    const custom = { focus: 40, rest: 8 };
    expect(phaseMinutes('pomodoro', 'long', custom, 10)).toBe(15);
    expect(phaseMinutes('desktime', 'focus', custom, 10)).toBe(52);
    expect(phaseMinutes('custom', 'break', custom, 10)).toBe(8);
    expect(phaseMinutes('kaizen', 'focus', custom, 17)).toBe(17);
    expect(kaizenFocusMinutes(starterPlanner(profile, true, today))).toBe(11);
    expect(kaizenPrompt(today)).toMatch(/\?$/);
  });

  it('adds the Productivity tab and its lists to an older planner once, after Insights', () => {
    const fresh = starterPlanner(profile, true, today);
    const old = {
      ...fresh,
      pages: fresh.pages.filter((p) => p.id !== 'p-productivity'),
      collections: fresh.collections.filter((c) => c.id !== 'c-focus' && c.id !== 'c-kaizen'),
      blocks: fresh.blocks.filter((b) => b.pageId !== 'p-productivity'),
      records: fresh.records.filter((r) => r.collectionId !== 'c-focus' && r.collectionId !== 'c-kaizen'),
    };
    const up = upgradePlanner(old);
    const ids = [...up.pages].sort((a, b) => a.order - b.order).map((p) => p.id);
    expect(ids.indexOf('p-productivity')).toBe(ids.indexOf('p-insights') + 1);
    expect(up.collections.filter((c) => c.id === 'c-focus' || c.id === 'c-kaizen')).toHaveLength(2);
    expect(up.blocks.filter((b) => b.pageId === 'p-productivity').map((b) => b.type)).toEqual(['focus', 'focusStats', 'kaizen', 'checklist', 'chart', 'chart', 'table']);
    expect(up.records).toEqual(old.records);
    expect(upgradePlanner(up)).toEqual(up);
  });
});
