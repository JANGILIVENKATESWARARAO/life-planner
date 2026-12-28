import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleCalendarService } from './google-calendar.service';

vi.mock('../storage/idb', () => ({ idbGet: vi.fn().mockResolvedValue(undefined), idbSet: vi.fn().mockResolvedValue(undefined) }));

/** A fake Google sign-in window: each request signs in the next queued account. */
const queue: string[] = [];
function fakeGoogle(): void {
  (globalThis as { google?: unknown }).google = {
    accounts: {
      oauth2: {
        initTokenClient: (config: { callback: (r: { access_token: string; expires_in: number }) => void }) => ({
          requestAccessToken: () => {
            const email = queue.shift() ?? 'nobody@gmail.com';
            setTimeout(() => config.callback({ access_token: `token-${email}`, expires_in: 3600 }));
          },
        }),
        hasGrantedAllScopes: () => true,
        revoke: () => undefined,
      },
    },
  };
}

describe('GoogleCalendarService', () => {
  it('connects several Google accounts and shows the events of each', async () => {
    fakeGoogle();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const email = String((init.headers as Record<string, string>)['Authorization']).replace('Bearer token-', '');
      if (url.includes('/calendarList')) return new Response(JSON.stringify({ items: [{ id: email, summary: email, primary: true }] }));
      if (url.includes('/events')) {
        return new Response(JSON.stringify({ items: [{ id: 'same', summary: `Meeting for ${email}`, start: { date: '2027-01-05' }, end: { date: '2027-01-06' } }] }));
      }
      return new Response(JSON.stringify({ items: [] }));
    }));
    try {
      const google = TestBed.inject(GoogleCalendarService);
      await google.ready;
      google.setClientId('123-abc.apps.googleusercontent.com');
      queue.push('a@gmail.com', 'b@gmail.com', 'a@gmail.com');
      await google.addAccount();
      await google.addAccount();
      expect(google.accounts().map((a) => a.email)).toEqual(['a@gmail.com', 'b@gmail.com']);
      expect(google.status()).toBe('on');
      // Choosing an account that is already there does not add it twice.
      await google.addAccount();
      expect(google.accounts().length).toBe(2);

      await google.load('2027-01');
      const day = google.byDay('2027-01').get('2027-01-05') ?? [];
      expect(day.map((item) => item.title).sort()).toEqual(['Meeting for a@gmail.com', 'Meeting for b@gmail.com']);
      expect(new Set(day.map((item) => item.id)).size).toBe(2);

      const first = google.accounts()[0];
      google.disconnect(first.id);
      expect(google.accountStatus(first.id).state).toBe('off');
      expect((google.byDay('2027-01').get('2027-01-05') ?? []).map((item) => item.title)).toEqual(['Meeting for b@gmail.com']);
      google.remove(first.id);
      expect(google.accounts().map((a) => a.email)).toEqual(['b@gmail.com']);
    } finally {
      vi.unstubAllGlobals();
      delete (globalThis as { google?: unknown }).google;
    }
  });
});
