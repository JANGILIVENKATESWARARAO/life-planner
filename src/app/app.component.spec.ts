import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from './core/storage/planner-store.service';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  it('shows the welcome screen when nothing is saved, then the app', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AppComponent);
    const store = TestBed.inject(PlannerStore);
    store.loaded.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-welcome')).not.toBeNull();
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-side-nav')).not.toBeNull();
  });

  it('opens quick add with Ctrl+K', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AppComponent);
    const store = TestBed.inject(PlannerStore);
    store.loaded.set(true);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.quickAdd()).toBe(true);
  });
});
