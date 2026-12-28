import { describe, expect, it, vi } from 'vitest';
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

  it('requests a code without an email field and displays only the masked address', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    auth.fetcher = async () => new Response(JSON.stringify({ message: 'A 6-digit code was sent to your registered email: owner*****@example.com.' }), { status: 202 });
    store.beginSession('landing');
    const fixture = TestBed.createComponent(WelcomeComponent);
    const welcome = fixture.componentInstance;
    welcome.go('user');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Forgot password?');
    welcome.go('forgot');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[type="email"]')).toBeNull();
    await welcome.sendCode(new Event('submit'));
    fixture.detectChanges();
    expect(welcome.step()).toBe('reset');
    expect(fixture.nativeElement.textContent).toContain('owner*****@example.com');
    welcome.code.set('123456');
    welcome.newPassword.set('NewPass99');
    welcome.repeatPassword.set('NewPass98');
    expect(welcome.mismatch()).toBe(true);
    expect(welcome.canReset()).toBe(false);
    welcome.repeatPassword.set('NewPass99');
    expect(welcome.canReset()).toBe(true);
  });
  it('waits 60 seconds before resending and clears the previous code on success', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(WelcomeComponent);
    const welcome = fixture.componentInstance;
    const request = vi.spyOn(welcome.auth, 'forgot').mockResolvedValue(true);
    try {
      welcome.go('forgot');
      await welcome.sendCode(new Event('submit'));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Resend code in 60s');
      await welcome.sendCode(new Event('click'));
      expect(request).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(59_000);
      expect(welcome.resendSeconds()).toBe(1);
      vi.advanceTimersByTime(1000);
      expect(welcome.resendSeconds()).toBe(0);
      welcome.code.set('123456');
      await welcome.sendCode(new Event('click'));
      expect(request).toHaveBeenCalledTimes(2);
      expect(welcome.code()).toBe('');
      expect(welcome.resendSeconds()).toBe(60);
    } finally {
      fixture.destroy();
      request.mockRestore();
      vi.useRealTimers();
    }
  });
});
