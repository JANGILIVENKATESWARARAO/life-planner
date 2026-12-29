import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { todayIso } from '../../core/domain/dates';
import { SLEEP_ID } from '../../core/domain/sleep';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { SleepBlockComponent } from './sleep-block.component';

describe('SleepBlockComponent', () => {
  it('opens a new entry for today, then reopens it after it has been logged', () => {
    const store = TestBed.inject(PlannerStore);
    const dialog = TestBed.inject(RecordDialogService);
    const today = todayIso();
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const fixture = TestBed.createComponent(SleepBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-fitness').find((b) => b.type === 'sleep'));
    fixture.detectChanges();
    fixture.componentInstance.logToday();
    expect(dialog.state()).toMatchObject({ collectionId: SLEEP_ID, recordId: '', preset: { date: today } });
    const recordId = store.addRecord(SLEEP_ID, { date: today, sleep: '00:30', wake: '08:15' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('7h 45m');
    expect(fixture.componentInstance.week()).toMatchObject({ lateSleeps: 1, lateWakes: 1 });
    fixture.componentInstance.logToday();
    expect(dialog.state()).toMatchObject({ collectionId: SLEEP_ID, recordId });
  });

  it('saves bedtime for the next morning and wake-up for today with one tap', () => {
    const store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const fixture = TestBed.createComponent(SleepBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-fitness').find((b) => b.type === 'sleep'));
    const today = todayIso();
    const [y, m, d] = today.split('-').map(Number);
    fixture.componentInstance.now = () => new Date(y, m - 1, d, 23, 40);
    fixture.componentInstance.stamp('sleep');
    expect(store.records(SLEEP_ID).find((r) => r.values['sleep'] === '23:40')!.values['date'] > today).toBe(true);
    fixture.componentInstance.now = () => new Date(y, m - 1, d, 7, 5);
    fixture.componentInstance.stamp('wake');
    expect(store.records(SLEEP_ID).find((r) => r.values['date'] === today)!.values['wake']).toBe('07:05');
  });
});
