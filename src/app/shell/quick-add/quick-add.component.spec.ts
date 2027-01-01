import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { QuickAddComponent } from './quick-add.component';

describe('QuickAddComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('understands a line as you type and saves it on Enter', () => {
    const fixture = TestBed.createComponent(QuickAddComponent);
    fixture.detectChanges();
    fixture.componentInstance.text.set('spent 450 food');
    fixture.detectChanges();
    expect(fixture.componentInstance.parsed()!.collection.name).toBe('Expenses');
    expect(fixture.nativeElement.textContent).toContain('Food');
    fixture.componentInstance.save(new Event('submit'));
    const saved = store.records('c-expenses');
    expect(saved.length).toBe(1);
    expect(saved[0].values['amount']).toBe(450);
  });

  it('saves to a list you pick by hand', () => {
    const fixture = TestBed.createComponent(QuickAddComponent);
    fixture.detectChanges();
    fixture.componentInstance.forced.set('c-events');
    fixture.componentInstance.text.set('spent 450 food');
    expect(fixture.componentInstance.parsed()!.collection.id).toBe('c-events');
  });

  it('can save with the touch submit button', () => {
    const fixture = TestBed.createComponent(QuickAddComponent);
    fixture.componentInstance.text.set('spent 450 food');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button[type="submit"]').click();
    expect(store.records('c-expenses').length).toBe(1);
  });

  it('adds a sleep line to the same night instead of a second row', () => {
    const fixture = TestBed.createComponent(QuickAddComponent);
    fixture.detectChanges();
    fixture.componentInstance.text.set('slept 23:40');
    fixture.componentInstance.save(new Event('submit'));
    fixture.componentInstance.text.set('woke 7:10');
    fixture.componentInstance.save(new Event('submit'));
    const nights = store.records('c-sleep');
    expect(nights.length).toBe(1);
    expect(nights[0].values).toMatchObject({ sleep: '23:40', wake: '07:10' });
  });

  it('saves a time of day on tasks without adding it to other lists', () => {
    const fixture = TestBed.createComponent(QuickAddComponent);
    const component = fixture.componentInstance;
    component.forced.set('c-tasks');
    component.text.set('task Morning stretch');
    component.period.set('Morning');
    component.save(new Event('submit'));
    expect(store.records('c-tasks')[0].values).toMatchObject({ title: 'Morning stretch', timeOfDay: 'Morning' });
    expect(component.period()).toBe('');
    component.forced.set('');
    component.text.set('spent 450 food');
    expect(component.periodField()).toBeUndefined();
    component.save(new Event('submit'));
    expect(store.records('c-expenses')[0].values['timeOfDay']).toBeUndefined();
  });
});
