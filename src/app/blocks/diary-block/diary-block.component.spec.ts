import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { addDays, todayIso } from '../../core/domain/dates';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { TodayBlockComponent } from '../today-block/today-block.component';
import { DiaryBlockComponent, onThisDay, streak } from './diary-block.component';

describe('DiaryBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('finds the same day in earlier years, for any year', () => {
    const days = [{ date: '2026-12-24' }, { date: '2025-12-24' }, { date: '2026-12-23' }, { date: '2028-12-24' }];
    expect(onThisDay(days, '2027-12-24').map((d) => d.date)).toEqual(['2026-12-24', '2025-12-24']);
  });

  it('counts days in a row', () => {
    expect(streak(new Set(['2027-01-01', '2026-12-31', '2026-12-30', '2026-12-28']), '2027-01-01')).toBe(3);
    expect(streak(new Set(['2026-12-31']), '2027-01-01')).toBe(1);
    expect(streak(new Set(), '2027-01-01')).toBe(0);
  });

  it('shares the same mood with Today without creating a diary entry', () => {
    const diaryFixture = TestBed.createComponent(DiaryBlockComponent);
    diaryFixture.componentRef.setInput('block', store.blocks('p-diary')[0]);
    diaryFixture.detectChanges();
    const todayFixture = TestBed.createComponent(TodayBlockComponent);
    todayFixture.componentRef.setInput('block', store.blocks('p-today').find((b) => b.type === 'today')!);
    todayFixture.detectChanges();
    const diary = diaryFixture.componentInstance;
    const today = todayFixture.componentInstance;

    diary.setMood('Good');
    expect(today.checkin()?.moodValue).toBe('Good');
    expect(store.records('c-diary')).toHaveLength(0);
    today.setMood('Great');
    expect(diary.selectedMood()).toBe('Great');
    diary.setMood('Great');
    expect(today.checkin()?.moodValue).toBe('');
  });

  it('uses the selected date and keeps old Diary moods untouched', () => {
    const yesterday = addDays(todayIso(), -1);
    store.addRecord('c-diary', { date: yesterday, title: 'Older entry', entry: '<p>Words</p>', mood: 'Great' });
    store.upsertForDate('c-daily', 'date', yesterday, { mood: 'Low' });
    const fixture = TestBed.createComponent(DiaryBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-diary')[0]);
    fixture.detectChanges();
    const diary = fixture.componentInstance;
    diary.go(yesterday);
    expect(diary.selectedMood()).toBe('Low');
    expect(diary.current()?.mood).toBe('Low');
    diary.setMood('Good');
    expect(store.records('c-daily').find((record) => record.values['date'] === yesterday)?.values['mood']).toBe('Good');
    expect(store.records('c-diary')[0].values['mood']).toBe('Great');
    diary.setMood('Good');
    expect(diary.selectedMood()).toBe('');
    expect(store.records('c-diary')[0].values['mood']).toBe('Great');
  });

  it('keeps an older Diary mood without treating it as a Daily log mood', () => {
    const yesterday = addDays(todayIso(), -1);
    store.addRecord('c-diary', { date: yesterday, title: 'Older entry', entry: '<p>Words</p>', mood: 'Great' });
    const fixture = TestBed.createComponent(DiaryBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-diary')[0]);
    fixture.detectChanges();
    const diary = fixture.componentInstance;
    diary.go(yesterday);
    expect(diary.selectedMood()).toBe('');
    expect(diary.current()?.mood).toBe('');
    expect(store.records('c-diary')[0].values['mood']).toBe('Great');
    expect(store.records('c-daily').find((record) => record.values['date'] === yesterday)).toBeUndefined();
  });

  it('only creates an entry once you write, then updates it', () => {
    const fixture = TestBed.createComponent(DiaryBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-diary')[0]);
    fixture.detectChanges();
    const diary = fixture.componentInstance;
    const count = () => store.records('c-diary').length;
    diary.edit('<p></p>');
    diary.flush();
    expect(count()).toBe(0);
    diary.edit('<p>A good day</p>');
    diary.flush();
    expect(count()).toBe(1);
    diary.setMood('Good');
    expect(store.records('c-daily').find((record) => record.values['date'] === todayIso())?.values['mood']).toBe('Good');
    expect(store.records('c-diary')[0].values['mood']).not.toBe('Good');
    expect(store.records('c-diary')[0].values['date']).toBe(todayIso());
    diary.step(1);
    expect(diary.day()).toBe(todayIso());
    diary.step(-1);
    expect(diary.day()).toBe(addDays(todayIso(), -1));
  });
});
