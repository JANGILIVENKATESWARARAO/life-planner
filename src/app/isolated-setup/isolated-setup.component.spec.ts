import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { IsolatedSetupComponent } from './isolated-setup.component';
import { PRODUCTION_ORIGIN, TEST_V2_ORIGIN, isolatedEntry } from './isolated-site';

afterEach(() => { vi.unstubAllGlobals(); });

describe('isolated setup', () => {
  it('uses the same entry points in test-v2 and production', () => {
    for (const origin of [PRODUCTION_ORIGIN, TEST_V2_ORIGIN]) {
      expect(isolatedEntry({ origin, pathname: '/' })).toBe('setup');
      expect(isolatedEntry({ origin, pathname: '/setup' })).toBe('setup');
      expect(isolatedEntry({ origin, pathname: '/sample' })).toBe('sample');
    }
    expect(isolatedEntry({ origin: 'https://test--jangililifeplanner.netlify.app', pathname: '/setup' })).toBe('legacy');
  });

  it('shows sample data as an option when private sign-in is off', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
    const fixture = TestBed.createComponent(IsolatedSetupComponent);
    await vi.waitFor(() => expect(fixture.componentInstance.phase()).toBe('unavailable'));
    fixture.detectChanges();
    expect(fixture.componentInstance.phase()).toBe('unavailable');
    expect(fixture.nativeElement.textContent).toContain('Continue as guest');
  });

  it('does not send a password when the confirmation does not match', async () => {
    const fetcher = vi.fn(async () => Response.json({ signedIn: false }));
    vi.stubGlobal('fetch', fetcher);
    const fixture = TestBed.createComponent(IsolatedSetupComponent);
    const setup = fixture.componentInstance;
    await vi.waitFor(() => expect(setup.phase()).toBe('sign-in'));
    setup.password.set('example-123');
    setup.repeatPassword.set('example-456');
    setup.email.set('example@example.test');
    await setup.signUp(new Event('submit'));
    expect(setup.error()).toContain('match');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('submits signup once and asks the user to check email', async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => String(url).endsWith('/auth/sign-up')
      ? new Response(null, { status: 202 }) : Response.json({ signedIn: false }));
    vi.stubGlobal('fetch', fetcher);
    const fixture = TestBed.createComponent(IsolatedSetupComponent);
    const setup = fixture.componentInstance;
    await vi.waitFor(() => expect(setup.phase()).toBe('sign-in'));
    setup.showAuth('sign-up');
    setup.email.set('example@example.test');
    setup.password.set('example-123');
    setup.repeatPassword.set('example-123');
    await setup.signUp(new Event('submit'));
    expect(setup.phase()).toBe('sign-in');
    expect(setup.notice()).toContain('check your email');
    expect(setup.password()).toBe('');
    expect(setup.repeatPassword()).toBe('');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
