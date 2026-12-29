import { describe, expect, it } from 'vitest';
import { PlannerRecord } from './model';
import { newRecordError } from './record-validation';
import { SLEEP_ID, sleepEntry, sleepWeek, timeMinutes } from './sleep';
import { starterPlanner, upgradePlanner } from './templates';

const today = '2026-12-29';
const profile = { name: 'Test', currency: 'INR', theme: 'light' } as const;
function entry(sleep: string, wake: string, date = today) {
  const record: PlannerRecord = { id: date, collectionId: SLEEP_ID, created: date, values: { sleep, wake, date } };
  return sleepEntry(record, 23 * 60, 7 * 60 + 30);
}

describe('sleep log', () => {
  it('calculates overnight and after-midnight sleep and flags missed targets', () => {
    expect(entry('22:45', '06:15')).toMatchObject({ minutes: 450, lateSleep: false, lateWake: false });
    expect(entry('00:30', '08:15')).toMatchObject({ minutes: 465, lateSleep: true, lateWake: true });
    expect(entry('23:00', '07:30')).toMatchObject({ lateSleep: false, lateWake: false });
    expect(timeMinutes('25:00')).toBe(null);
  });

  it('averages complete nights only and counts late flags from the last seven dates', () => {
    const entries = [entry('22:45', '06:15'), entry('23:30', '', '2026-12-28'), entry('00:30', '08:00', '2026-12-23'), entry('01:00', '10:00', '2026-12-22'), entry('01:00', '10:00', '2026-12-30')];
    expect(sleepWeek(entries, today)).toEqual({ average: 450, nights: 2, lateSleeps: 2, lateWakes: 1 });
    expect(entry('00:00', '00:00').minutes).toBe(null);
    expect(sleepWeek([], today).average).toBe(null);
  });

  it('installs one card in existing Fitness pages without changing workouts', () => {
    const fresh = starterPlanner(profile, true, today);
    const old = { ...fresh, collections: fresh.collections.filter((c) => c.id !== SLEEP_ID), blocks: fresh.blocks.filter((b) => b.type !== 'sleep') };
    const upgraded = upgradePlanner(old);
    expect(upgraded.records).toEqual(old.records);
    expect(upgraded.blocks.filter((b) => b.pageId === 'p-fitness' && b.type === 'sleep')).toHaveLength(1);
    expect(upgradePlanner(upgraded)).toEqual(upgraded);
    const list = fresh.collections.find((c) => c.id === SLEEP_ID)!;
    expect(newRecordError(list, { date: today, note: 'Just a note' })).toBe('Enter a sleep or wake-up time.');
    expect(newRecordError(list, { date: today, sleep: '23:45' })).toBe('');
  });
});
