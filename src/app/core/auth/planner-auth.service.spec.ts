import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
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
    auth.fetcher = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { action: string; code?: string };
      if (body.action === 'forgot') return json(202, { message: 'If this email matches your account, a 6-digit code is on its way.' });
      return body.code === '123456' ? json(200, { username: 'JangiliBuilds' }) : json(400, { error: 'The email or code is not right.' });
    };
    store.beginSession('landing');
    expect(await auth.forgot('me@gmail.com')).toBe(true);
    expect(auth.notice()).toContain('6-digit code');
    await auth.reset('me@gmail.com', '000000', 'NewPass99');
    expect(auth.error()).toBe('The email or code is not right.');
    expect(store.session()).toBe('landing');
    await auth.reset('me@gmail.com', '123456', 'NewPass99');
    expect(store.session()).toBe('owner');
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
