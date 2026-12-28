import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleCalendarService } from '../google/google-calendar.service';
import { MicrosoftCalendarService } from '../microsoft/microsoft-calendar.service';
import { PlannerStore } from '../storage/planner-store.service';
import { PlannerConfigService } from './planner-config.service';

vi.mock('../storage/idb', () => ({ idbGet: vi.fn().mockResolvedValue(undefined), idbSet: vi.fn().mockResolvedValue(undefined), idbDelete: vi.fn().mockResolvedValue(undefined) }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('PlannerConfigService', () => {
  it('loads the saved client IDs after sign-in, then saves changes', async () => {
    const store = TestBed.inject(PlannerStore);
    const google = TestBed.inject(GoogleCalendarService);
    const microsoft = TestBed.inject(MicrosoftCalendarService);
    const config = TestBed.inject(PlannerConfigService);
    const puts: string[] = [];
    config.fetcher = async (_url, init) => {
      if (init?.method === 'PUT') {
        puts.push(String(init.body));
        return new Response(null, { status: 204 });
      }
      return json(200, { config: {
        googleClientId: '123-abc.apps.googleusercontent.com',
        microsoft: [{ id: 'ms-work', label: 'Work', clientId: '00000000-0000-0000-0000-000000000000', tenant: 'organizations', tone: 'teal', enabled: true }],
      } });
    };
    store.beginSession('owner');
    await config.load();
    expect(config.state()).toBe('ready');
    expect(google.settings().clientId).toBe('123-abc.apps.googleusercontent.com');
    expect(microsoft.connections().map((row) => [row.id, row.label, row.clientId])).toEqual([['ms-work', 'Work', '00000000-0000-0000-0000-000000000000']]);
    microsoft.update('ms-work', { label: 'eDynamix' });
    await vi.waitFor(() => expect(puts.length).toBe(1), { timeout: 3000 });
    expect(JSON.parse(puts[0]).microsoft[0].label).toBe('eDynamix');
    config.reset();
    expect(config.state()).toBe('idle');
  });

  it('shows a plain message when the server cannot be reached', async () => {
    const store = TestBed.inject(PlannerStore);
    const config = TestBed.inject(PlannerConfigService);
    config.fetcher = async () => { throw new TypeError('offline'); };
    store.beginSession('owner');
    await config.load();
    expect(config.state()).toBe('error');
    expect(config.message()).toContain('Could not reach the planner server');
  });
});
