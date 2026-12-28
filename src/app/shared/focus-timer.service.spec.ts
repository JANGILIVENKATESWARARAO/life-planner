import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../core/storage/planner-store.service';
import { FocusTimerService, clock } from './focus-timer.service';

describe('FocusTimerService', () => {
  let store: PlannerStore;
  let timer: FocusTimerService;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T09:00:00'));
    localStorage.clear();
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    timer = TestBed.inject(FocusTimerService);
  });
  afterEach(() => {
    timer.reset();
    vi.useRealTimers();
  });

  it('runs a Pomodoro round, saves it, and starts the short break', () => {
    timer.setIntention('Write the plan');
    timer.start();
    expect(timer.display()).toBe('25:00');
    vi.advanceTimersByTime(10 * 60_000);
    expect(timer.display()).toBe('15:00');
    vi.advanceTimersByTime(15 * 60_000);
    const saved = store.records('c-focus');
    expect(saved).toHaveLength(1);
    expect(saved[0].values).toMatchObject({ task: 'Write the plan', minutes: 25, technique: 'Pomodoro', result: 'Completed', date: '2026-12-25', time: '09:00' });
    expect(timer.state()).toMatchObject({ phase: 'break', status: 'running', round: 1 });
    expect(timer.display()).toBe('05:00');
    timer.rate(4);
    expect(store.records('c-focus')[0].values['rating']).toBe(4);
  });

  it('gives a long break after four Pomodoro rounds', () => {
    for (let i = 0; i < 4; i++) {
      timer.start();
      vi.advanceTimersByTime(25 * 60_000);
      if (i < 3) vi.advanceTimersByTime(5 * 60_000);
    }
    expect(timer.state().phase).toBe('long');
    expect(timer.display()).toBe('15:00');
  });

  it('keeps time while paused and saves an early stop of a minute or more', () => {
    timer.start();
    vi.advanceTimersByTime(4 * 60_000);
    timer.pause();
    vi.advanceTimersByTime(30 * 60_000);
    expect(timer.display()).toBe('21:00');
    timer.start();
    vi.advanceTimersByTime(6 * 60_000);
    timer.stop();
    expect(store.records('c-focus')[0].values).toMatchObject({ minutes: 10, result: 'Stopped early' });
    expect(timer.state()).toMatchObject({ phase: 'focus', status: 'idle' });
  });

  it('does not save a reset or a stop under a minute', () => {
    timer.start();
    vi.advanceTimersByTime(30_000);
    timer.stop();
    timer.start();
    vi.advanceTimersByTime(5 * 60_000);
    timer.reset();
    expect(store.records('c-focus')).toHaveLength(0);
  });

  it('makes each Kaizen session one minute longer', () => {
    timer.setTechnique('kaizen');
    expect(timer.display()).toBe('10:00');
    timer.start();
    vi.advanceTimersByTime(10 * 60_000);
    timer.stop();
    expect(timer.minutesFor('focus')).toBe(11);
  });

  it('only changes the technique while the timer is stopped', () => {
    timer.start();
    timer.setTechnique('deep');
    expect(timer.state().technique).toBe('pomodoro');
    timer.reset();
    timer.setTechnique('deep');
    expect(timer.display()).toBe('1:30:00');
  });

  it('formats the clock', () => {
    expect(clock(0)).toBe('00:00');
    expect(clock(59_001)).toBe('01:00');
    expect(clock(90 * 60_000)).toBe('1:30:00');
  });
});
