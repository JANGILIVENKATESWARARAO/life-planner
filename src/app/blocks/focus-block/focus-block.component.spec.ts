import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { todayIso } from '../../core/domain/dates';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { FocusTimerService } from '../../shared/focus-timer.service';
import { FocusBlockComponent } from './focus-block.component';

describe('FocusBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    localStorage.clear();
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });
  afterEach(() => TestBed.inject(FocusTimerService).reset());

  it('offers today\'s open tasks and links the picked one', () => {
    const fixture = TestBed.createComponent(FocusBlockComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const open = store.records('c-tasks').filter((r) => r.values['date'] === todayIso() && !r.values['done']);
    expect(c.tasks().length).toBe(Math.min(4, open.length));
    c.pickTask(c.tasks()[0]);
    expect(c.state()).toMatchObject({ intention: c.tasks()[0].title, taskId: c.tasks()[0].id });
    c.typeIntention('Something else');
    expect(c.state().taskId).toBe('');
  });

  it('starts and pauses from one button', () => {
    const fixture = TestBed.createComponent(FocusBlockComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.toggle();
    expect(c.running()).toBe(true);
    c.toggle();
    expect(c.state().status).toBe('paused');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Resume');
  });
});
