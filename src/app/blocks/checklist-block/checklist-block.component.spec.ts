import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ChecklistBlockComponent } from './checklist-block.component';

describe('ChecklistBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it("shows today's tasks and ticks one off", () => {
    const block = store.blocks('p-today').find((b) => b.type === 'checklist' && b.collectionId === 'c-tasks')!;
    const fixture = TestBed.createComponent(ChecklistBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    const items = fixture.nativeElement.querySelectorAll('li');
    expect(items.length).toBeGreaterThan(0);
    const before = fixture.componentInstance.doneCount();
    const open = [...items].find((li: Element) => !li.querySelector('button[aria-pressed="true"]')) as HTMLElement;
    (open.querySelector('button[aria-pressed]') as HTMLButtonElement).click();
    expect(fixture.componentInstance.doneCount()).toBe(before + 1);
  });

  it('saves the selected time of day and shows it beside the task', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'checklist' && b.collectionId === 'c-tasks')!;
    const fixture = TestBed.createComponent(ChecklistBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = root.querySelector('form')!;
    const input = form.querySelector('input')!;
    const picker = form.querySelector('select')!;
    expect(Array.from(picker.options, (option) => option.text)).toEqual(['Any time', 'Morning', 'Afternoon', 'Evening', 'Night']);
    input.value = 'Stretch before bed';
    input.dispatchEvent(new Event('input'));
    picker.value = 'Night';
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.period()).toBe('Night');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    const task = store.records('c-tasks').find((row) => row.values['title'] === 'Stretch before bed');
    expect(task?.values['timeOfDay']).toBe('Night');
    expect(fixture.componentInstance.meta(task!)).toContain('Night');
    expect(picker.value).toBe('');
  });
});
