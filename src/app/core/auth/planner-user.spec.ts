import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../storage/planner-store.service';
import { PlannerAuthService } from './planner-auth.service';
import { isPlannerUser, PLANNER_USER } from './planner-user';

describe('test user validation', () => {
  it('accepts only the configured username and password', () => {
    expect(isPlannerUser(PLANNER_USER.username, PLANNER_USER.password)).toBe(true);
    expect(isPlannerUser('wrong-user', PLANNER_USER.password)).toBe(false);
    expect(isPlannerUser(PLANNER_USER.username, 'wrong-password')).toBe(false);
    expect(isPlannerUser('', '')).toBe(false);
  });

  it('does not start an owner session for incorrect details', async () => {
    const store = TestBed.inject(PlannerStore);
    const auth = TestBed.inject(PlannerAuthService);
    store.beginSession('landing');
    await auth.login(PLANNER_USER.username, 'wrong-password');
    expect(store.session()).toBe('landing');
    expect(auth.error()).toBe('Username or password is incorrect.');
    await auth.login(PLANNER_USER.username, PLANNER_USER.password);
    expect(store.session()).toBe('owner');
    expect(store.data()).toBeNull();
  });
});
