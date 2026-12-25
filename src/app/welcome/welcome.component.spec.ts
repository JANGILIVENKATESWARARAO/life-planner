import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../core/storage/planner-store.service';
import { WelcomeComponent } from './welcome.component';

describe('WelcomeComponent', () => {
  it('starts a planner with the name and currency you typed', () => {
    const fixture = TestBed.createComponent(WelcomeComponent);
    fixture.detectChanges();
    fixture.componentInstance.name.set('Jangili');
    fixture.componentInstance.currency.set('USD');
    fixture.componentInstance.start(true);
    const store = TestBed.inject(PlannerStore);
    expect(store.profile().name).toBe('Jangili');
    expect(store.currency()).toBe('USD');
    expect(store.pages().map((p) => p.title)).toEqual(['Today', 'Insights', 'Productivity', 'Calendar', 'Vision Board', 'Notebook', 'Assistant', 'Diary', 'Hydraa', 'Money', 'Fitness']);
  });
});
