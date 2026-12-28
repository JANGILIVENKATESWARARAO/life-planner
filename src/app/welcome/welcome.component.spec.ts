import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerAuthService } from '../core/auth/planner-auth.service';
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

  it('walks through forgot password: email, then code and new password', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    auth.fetcher = async () => new Response(JSON.stringify({ message: 'If this email matches your account, a 6-digit code is on its way.' }), { status: 202 });
    store.beginSession('landing');
    const fixture = TestBed.createComponent(WelcomeComponent);
    const welcome = fixture.componentInstance;
    welcome.go('user');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Forgot password?');
    welcome.go('forgot');
    welcome.email.set('jangilibuilds@gmail.com');
    await welcome.sendCode(new Event('submit'));
    fixture.detectChanges();
    expect(welcome.step()).toBe('reset');
    expect(fixture.nativeElement.textContent).toContain('6-digit code is on its way');
    welcome.code.set('123456');
    welcome.newPassword.set('NewPass99');
    welcome.repeatPassword.set('NewPass98');
    expect(welcome.mismatch()).toBe(true);
    expect(welcome.canReset()).toBe(false);
    welcome.repeatPassword.set('NewPass99');
    expect(welcome.canReset()).toBe(true);
  });
});
