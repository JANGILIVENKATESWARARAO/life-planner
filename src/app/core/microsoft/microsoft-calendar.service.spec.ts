import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MicrosoftCalendarService } from './microsoft-calendar.service';

const fake = vi.hoisted(() => ({
  pending: [] as { homeAccountId: string; localAccountId: string; tenantId: string; username: string }[],
  accounts: [] as { homeAccountId: string; localAccountId: string; tenantId: string; username: string }[],
}));
vi.mock('../storage/idb', () => ({ idbGet: vi.fn().mockResolvedValue(undefined), idbSet: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@azure/msal-browser', () => ({
  InteractionRequiredAuthError: class extends Error {},
  PublicClientApplication: class {
    async initialize(): Promise<void> {}
    async loginPopup(): Promise<{ account: typeof fake.accounts[number] }> {
      const account = fake.pending.shift();
      if (!account) throw new Error('No test account');
      fake.accounts.push(account);
      return { account };
    }
    getAccount(filter: { homeAccountId: string; localAccountId: string; realm: string }): typeof fake.accounts[number] | null {
      return fake.accounts.find((a) => a.homeAccountId === filter.homeAccountId && a.localAccountId === filter.localAccountId && a.tenantId === filter.realm) ?? null;
    }
    async acquireTokenSilent(request: { account: typeof fake.accounts[number] }): Promise<{ accessToken: string }> {
      return { accessToken: request.account.username };
    }
    async clearCache(): Promise<void> {}
  },
}));

describe('MicrosoftCalendarService', () => {
  it('loads each account independently and disconnects just one', async () => {
    fake.accounts.length = 0;
    fake.pending.push(
      { homeAccountId: 'home-a', localAccountId: 'local-a', tenantId: 'tenant-a', username: 'a@example.test' },
      { homeAccountId: 'home-b', localAccountId: 'local-b', tenantId: 'tenant-b', username: 'b@example.test' },
    );
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      calls.push(headers['Authorization']);
      return new Response(JSON.stringify({ value: [{ id: 'same-id', subject: headers['Authorization'], start: { dateTime: '2027-01-05T09:30:00' }, end: { dateTime: '2027-01-05T10:00:00' } }] }), { status: 200 });
    }));
    try {
      const service = TestBed.inject(MicrosoftCalendarService);
      await service.ready;
      const clientId = '00000000-0000-0000-0000-000000000000';
      service.add();
      const first = service.connections()[0];
      service.update(first.id, { clientId, label: 'Work A' });
      await service.connect(first.id);
      service.add();
      const second = service.connections()[1];
      service.update(second.id, { label: 'Work B' });
      await service.connect(second.id);
      service.load('2027-01');
      await vi.waitFor(() => expect(service.loading()).toBe(false));
      const entries = service.byDay('2027-01').get('2027-01-05') ?? [];
      expect(entries.map((entry) => entry.source).sort()).toEqual(['Work A (a@example.test)', 'Work B (b@example.test)']);
      expect(calls.sort()).toEqual(['Bearer a@example.test', 'Bearer b@example.test']);
      service.disconnect(first.id);
      expect(service.byDay('2027-01').get('2027-01-05')?.map((entry) => entry.source)).toEqual(['Work B (b@example.test)']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses accounts saved to the planner account, keeping sign-ins on this browser', async () => {
    const service = TestBed.inject(MicrosoftCalendarService);
    await service.ready;
    await service.applySaved([
      { id: 'ms-a', label: 'Work', clientId: '00000000-0000-0000-0000-000000000000', tenant: 'organizations', tone: 'teal', enabled: true },
      { id: 'ms-b', label: 'Bad', clientId: '', tenant: 'not valid!', tone: 'plum', enabled: true },
    ]);
    expect(service.connections().map((row) => [row.id, row.label, row.username])).toEqual([['ms-a', 'Work', '']]);
    expect(service.savedRows()).toEqual([{ id: 'ms-a', label: 'Work', clientId: '00000000-0000-0000-0000-000000000000', tenant: 'organizations', tone: 'teal', enabled: true }]);
  });
});
