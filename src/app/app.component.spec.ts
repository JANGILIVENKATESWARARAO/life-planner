import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerAuthService } from './core/auth/planner-auth.service';
import { PlannerStore } from './core/storage/planner-store.service';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  it('shows the welcome screen when nothing is saved, then the app', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    // Not signed in: the start-up sign-in check answers 401, then the welcome screen shows.
    const auth = TestBed.inject(PlannerAuthService);
    auth.fetcher = async () => new Response(JSON.stringify({ error: 'Not signed in' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    const fixture = TestBed.createComponent(AppComponent);
    const store = TestBed.inject(PlannerStore);
    store.loaded.set(true);
    await vi.waitFor(() => expect(auth.checking()).toBe(false));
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
