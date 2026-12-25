import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { todayIso } from '../../core/domain/dates';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { HabitsBlockComponent } from './habits-block.component';

describe('HabitsBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('adds a habit, rejects duplicates, and removes it without losing check-ins', () => {
    const fixture = TestBed.createComponent(HabitsBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-today').find((b) => b.type === 'habits')!);
    fixture.detectChanges();
    const habits = fixture.componentInstance;
    habits.habitName.set('  Stretch  ');
    habits.addHabit();
    habits.habitName.set('stretch');
    habits.addHabit();
    expect(habits.rows().filter((r) => r.name.toLowerCase() === 'stretch')).toHaveLength(1);
    habits.toggle('Stretch', todayIso());
    habits.removing.set('Stretch');
    habits.removeHabit();
    expect(habits.rows().some((r) => r.name === 'Stretch')).toBe(false);
    expect(store.records('c-habits')).toHaveLength(1);
    habits.addHabit();
    expect(habits.rows().find((r) => r.name === 'Stretch')?.count).toBe(1);
  });

  it('asks before removing a habit check-in, and cancel keeps it', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'habits')!;
    const fixture = TestBed.createComponent(HabitsBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.rows().length).toBe(4);
    fixture.componentInstance.toggle('Journal', todayIso());
    expect(store.records('c-habits').length).toBe(1);
    fixture.componentInstance.toggle('Journal', todayIso());
    expect(store.records('c-habits').length).toBe(1);
    const deletion = TestBed.inject(DeleteConfirmService);
    deletion.cancel();
    expect(store.records('c-habits').length).toBe(1);
    fixture.componentInstance.toggle('Journal', todayIso());
    deletion.confirm();
    expect(store.records('c-habits').length).toBe(0);
  });
});
