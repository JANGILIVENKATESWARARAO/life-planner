import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../core/storage/planner-store.service';
import { WelcomeComponent } from './welcome.component';

describe('WelcomeComponent', () => {
  it('offers user and guest, then opens an isolated guest demo', () => {
    const store = TestBed.inject(PlannerStore);
    store.beginSession('landing');
    const fixture = TestBed.createComponent(WelcomeComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Continue as guest');
    expect(store.data()).toBeNull();
    fixture.componentInstance.guest();
    expect(store.session()).toBe('guest');
    expect(store.profile().name).toBe('Guest');
    expect(store.records('c-goals').length).toBeGreaterThan(0);
    store.beginSession('landing');
    expect(store.data()).toBeNull();
    expect(store.canUndo()).toBe(false);
  });
});
