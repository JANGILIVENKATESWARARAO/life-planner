import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { IsolatedSetupComponent } from './isolated-setup.component';
import { ISOLATED_ORIGIN, TEST_V2_ORIGIN, isolatedEntry } from './isolated-site';

afterEach(() => { vi.unstubAllGlobals(); });

describe('isolated setup', () => {
  it('does not change production entry points', () => {
    expect(isolatedEntry({ origin: 'https://jangililifeplanner.netlify.app', pathname: '/setup' })).toBe('legacy');
    expect(isolatedEntry({ origin: ISOLATED_ORIGIN, pathname: '/' })).toBe('setup');
    expect(isolatedEntry({ origin: ISOLATED_ORIGIN, pathname: '/setup' })).toBe('setup');
    expect(isolatedEntry({ origin: ISOLATED_ORIGIN, pathname: '/sample' })).toBe('sample');
    expect(isolatedEntry({ origin: TEST_V2_ORIGIN, pathname: '/setup' })).toBe('setup');
    expect(isolatedEntry({ origin: TEST_V2_ORIGIN, pathname: '/sample' })).toBe('sample');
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
    setup.password.set('example-123');
    setup.repeatPassword.set('example-456');
    await setup.acceptInvite(new Event('submit'));
    expect(setup.error()).toContain('match');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
