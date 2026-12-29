import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleSheetsSyncService } from '../google/google-sheets-sync.service';
import { PlannerStore } from '../storage/planner-store.service';
import { PlannerAuthService } from './planner-auth.service';
import { PlannerConfigService } from './planner-config.service';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('PlannerAuthService', () => {
  it('signs in only when the server accepts the password', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    TestBed.inject(PlannerConfigService).fetcher = async () => json(200, { config: null });
    const sent: unknown[] = [];
    auth.fetcher = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { password?: string };
      sent.push(body);
      return body.password === 'Right123' ? json(200, { username: 'JangiliBuilds' }) : json(401, { error: 'Username or password is incorrect.' });
    };
    store.beginSession('landing');
    await auth.login('JangiliBuilds', 'wrong');
    expect(store.session()).toBe('landing');
    expect(auth.error()).toBe('Username or password is incorrect.');
    await auth.login('JangiliBuilds', 'Right123');
    expect(store.session()).toBe('owner');
    expect(auth.username()).toBe('JangiliBuilds');
    expect(sent).toEqual([
      { action: 'login', username: 'JangiliBuilds', password: 'wrong' },
      { action: 'login', username: 'JangiliBuilds', password: 'Right123' },
    ]);
  });

  it('asks for a reset code, then resets the password and signs in', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    TestBed.inject(PlannerConfigService).fetcher = async () => json(200, { config: null });
    const requests: unknown[] = [];
    auth.fetcher = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { action: string; code?: string };
      requests.push(body);
      if (body.action === 'forgot') return json(202, { message: 'A 6-digit code was sent to your registered email: owner*****@example.com.' });
      return body.code === '123456' ? json(200, { username: 'JangiliBuilds' }) : json(400, { error: 'The code is not right.' });
    };
    store.beginSession('landing');
    expect(await auth.forgot()).toBe(true);
    expect(auth.notice()).toContain('owner*****@example.com');
    await auth.reset('000000', 'NewPass99');
    expect(auth.error()).toBe('The code is not right.');
    expect(store.session()).toBe('landing');
    await auth.reset('123456', 'NewPass99');
    expect(store.session()).toBe('owner');
    expect(requests).toEqual([
      { action: 'forgot' },
      { action: 'reset', code: '000000', password: 'NewPass99' },
      { action: 'reset', code: '123456', password: 'NewPass99' },
    ]);
  });

  it('restores Sheets only after the server verifies the owner and settings load', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    const config = TestBed.inject(PlannerConfigService);
    const sheets = TestBed.inject(GoogleSheetsSyncService);
    const restore = vi.spyOn(sheets, 'restoreOwner').mockResolvedValue(false);
    const clear = vi.spyOn(sheets, 'clearOwnerTab');
    vi.spyOn(config, 'load').mockImplementation(async () => { config.state.set('ready'); });
    store.beginSession('landing');
    auth.fetcher = async () => json(401, { error: 'Not signed in.' });
    await auth.resume();
    expect(restore).not.toHaveBeenCalled();
    expect(clear).toHaveBeenCalledOnce();
    auth.fetcher = async () => json(200, { username: 'JangiliBuilds' });
    await auth.resume();
    expect(restore).toHaveBeenCalledOnce();
    expect(store.session()).toBe('owner');
  });

  it('does not restore Sheets when the saved settings could not be loaded', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    const config = TestBed.inject(PlannerConfigService);
    const sheets = TestBed.inject(GoogleSheetsSyncService);
    const restore = vi.spyOn(sheets, 'restoreOwner').mockResolvedValue(false);
    vi.spyOn(config, 'load').mockImplementation(async () => { config.state.set('error'); });
    store.beginSession('landing');
    auth.fetcher = async () => json(200, { username: 'JangiliBuilds' });
    await auth.resume();
    expect(restore).not.toHaveBeenCalled();
    expect(store.session()).toBe('owner');
    expect(auth.checking()).toBe(false);
  });

  it('opens the planner again when an earlier sign-in is still valid', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    TestBed.inject(PlannerConfigService).fetcher = async () => json(200, { config: null });
    store.beginSession('landing');
    auth.fetcher = async () => json(401, { error: 'Not signed in.' });
    await auth.resume();
    expect(store.session()).toBe('landing');
    auth.fetcher = async () => json(200, { username: 'JangiliBuilds' });
    await auth.resume();
    expect(store.session()).toBe('owner');
    expect(auth.checking()).toBe(false);
  });
});
