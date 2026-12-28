import { Injectable, computed, signal } from '@angular/core';
import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser';
import type { AccountInfo } from '@azure/msal-browser';
import { createId, Tone } from '../domain/model';
import { GoogleItem, ShownGoogleItem, itemsByDay, monthWindow } from '../google/google-calendar';
import { idbGet, idbSet } from '../storage/idb';
import { GraphEvent, MicrosoftConnection, SavedMicrosoftConnection, graphEvent, graphPageUrl, savedConnection, validClientId, validTenant } from './microsoft-calendar';

type State = 'off' | 'connecting' | 'on' | 'reconnect' | 'error';
interface Status { state: State; message: string; }
interface Batch { at: number; items: GoogleItem[]; }
interface GraphPage { value?: GraphEvent[]; '@odata.nextLink'?: string; }
class CalendarMessage extends Error {}
const KEY = 'microsoft-calendar-connections';
const SCOPES = ['https://graph.microsoft.com/Calendars.ReadBasic'];
const MAX_PAGES = 50;
const FRESH_FOR = 5 * 60 * 1000;

/** Read-only default Outlook calendars. MSAL manages tokens in the current tab. */
@Injectable({ providedIn: 'root' })
export class MicrosoftCalendarService {
  readonly connections = signal<MicrosoftConnection[]>([]);
  readonly statuses = signal<Record<string, Status>>({});
  readonly version = signal(0);
  readonly loading = signal(false);
  readonly connecting = signal(false);
  readonly readyState = signal(false);
  readonly storageMessage = signal('');
  readonly redirectUri = typeof location === 'undefined' ? '' : `${location.origin}/msal-bridge`;
  readonly connectedCount = computed(() => this.connections().filter((item) => item.enabled && this.status(item.id).state === 'on').length);
  readonly attentionCount = computed(() => this.connections().filter((item) => item.enabled && ['reconnect', 'error'].includes(this.status(item.id).state)).length);
  /** What is saved to your planner account: client IDs, tenants, labels and colours, never sign-ins. */
  readonly savedRows = computed(() => this.connections().map(savedConnection));
  readonly ready: Promise<void>;
  private readonly cache = signal<Record<string, Record<string, Batch>>>({});
  private readonly clients = new Map<string, Promise<PublicClientApplication>>();
  private readonly inFlight = new Map<string, Promise<void>>();
  private epoch = 0;
  private saving: Promise<void> = Promise.resolve();

  constructor() {
    this.ready = this.restore().finally(() => this.readyState.set(true));
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.refresh();
    });
  }

  status(id: string): Status { return this.statuses()[id] ?? { state: 'off', message: '' }; }

  add(): void {
    const first = this.connections()[0];
    this.save([...this.connections(), {
      id: createId('ms'), label: '', clientId: first?.clientId ?? '', tenant: first?.tenant ?? 'organizations',
      tone: this.connections().length % 2 === 0 ? 'teal' : 'plum', enabled: true,
      homeAccountId: '', localAccountId: '', accountTenant: '', username: '',
    }]);
  }

  update(id: string, patch: Partial<Pick<MicrosoftConnection, 'label' | 'clientId' | 'tenant' | 'tone' | 'enabled'>>): void {
    const row = this.connections().find((item) => item.id === id);
    if (!row) return;
    const clean = { ...patch };
    if (clean.clientId !== undefined) clean.clientId = clean.clientId.trim();
    if (clean.tenant !== undefined) clean.tenant = clean.tenant.trim() || 'organizations';
    if (clean.label !== undefined) clean.label = clean.label.trim();
    const changedAuth = (clean.clientId !== undefined && clean.clientId !== row.clientId) || (clean.tenant !== undefined && clean.tenant !== row.tenant);
    const next = { ...row, ...clean, ...(changedAuth ? { homeAccountId: '', localAccountId: '', accountTenant: '', username: '' } : {}) };
    this.save(this.connections().map((item) => item.id === id ? next : item));
    if (changedAuth) this.setStatus(id, 'off', 'Sign in after changing Microsoft settings.');
    this.refresh();
  }

  /**
   * Uses the accounts saved to your planner account on another device or earlier.
   * Accounts already signed in on this browser stay signed in.
   */
  async applySaved(rows: readonly SavedMicrosoftConnection[]): Promise<void> {
    await this.ready;
    const local = new Map(this.connections().map((row) => [row.id, row]));
    const next = rows.filter((row) => validTenant(row.tenant)).map((row): MicrosoftConnection => {
      const before = local.get(row.id);
      const sameAuth = before && before.clientId === row.clientId && before.tenant === row.tenant;
      return {
        ...row,
        homeAccountId: sameAuth ? before.homeAccountId : '', localAccountId: sameAuth ? before.localAccountId : '',
        accountTenant: sameAuth ? before.accountTenant : '', username: sameAuth ? before.username : '',
      };
    });
    for (const row of this.connections()) {
      if (!next.some((item) => item.id === row.id)) this.cache.update((all) => { const copy = { ...all }; delete copy[row.id]; return copy; });
    }
    for (const row of next) {
      const before = local.get(row.id);
      if (before?.homeAccountId && !row.homeAccountId) this.setStatus(row.id, 'off', 'Sign in after changing Microsoft settings.');
    }
    this.save(next);
    this.refresh();
  }

  /** Only disconnects this planner; it does not sign out the Microsoft account in other apps. */
  disconnect(id: string): void {
    const row = this.connections().find((item) => item.id === id);
    if (!row) return;
    this.epoch++;
    this.save(this.connections().map((item) => item.id === id ? { ...item, homeAccountId: '', localAccountId: '', accountTenant: '', username: '' } : item));
    this.cache.update((all) => { const copy = { ...all }; delete copy[id]; return copy; });
    this.setStatus(id, 'off', 'Disconnected from this planner.');
    this.version.update((n) => n + 1);
    if (row.homeAccountId && validClientId(row.clientId)) {
      void this.client(row).then(async (client) => {
        const account = this.account(client, row);
        if (account) await client.clearCache({ account });
      }).catch(() => undefined);
    }
  }

  remove(id: string): void {
    this.disconnect(id);
    this.save(this.connections().filter((item) => item.id !== id));
  }

  async connect(id: string): Promise<void> {
    const row = this.connections().find((item) => item.id === id);
    if (!row || this.connecting()) return;
    if (!validClientId(row.clientId) || !validTenant(row.tenant)) {
      this.setStatus(id, 'error', 'Enter a valid Microsoft application (client) ID and tenant.');
      return;
    }
    this.connecting.set(true);
    this.setStatus(id, 'connecting', 'Finish signing in with Microsoft.');
    try {
      const client = await this.client(row);
      const result = await client.loginPopup({ scopes: SCOPES, prompt: 'select_account' });
      const account = result.account;
      if (!account) throw new Error('Microsoft did not return an account.');
      const latest = this.connections().find((item) => item.id === id);
      if (!latest) return;
      if (latest.clientId !== row.clientId || latest.tenant !== row.tenant) {
        this.setStatus(id, 'off', 'Settings changed while signing in. Please try again.');
        return;
      }
      const duplicate = this.connections().some((item) => item.id !== id && item.clientId === row.clientId && item.homeAccountId === account.homeAccountId && item.localAccountId === account.localAccountId && item.accountTenant === account.tenantId);
      if (duplicate) throw new CalendarMessage('This Microsoft account is already connected. Choose a different account.');
      this.save(this.connections().map((item) => item.id === id ? { ...item,
        homeAccountId: account.homeAccountId, localAccountId: account.localAccountId,
        accountTenant: account.tenantId, username: account.username,
      } : item));
      this.setStatus(id, 'on', 'Connected.');
      this.refresh();
    } catch (error) {
      if (this.connections().some((item) => item.id === id)) this.setStatus(id, 'error', this.errorText(error));
    } finally {
      this.connecting.set(false);
    }
  }

  refresh(): void {
    this.epoch++;
    this.cache.update((all) => Object.fromEntries(Object.entries(all).map(([id, months]) => [id,
      Object.fromEntries(Object.entries(months).map(([month, batch]) => [month, { ...batch, at: 0 }]))])));
    for (const row of this.connections()) if (row.homeAccountId && this.status(row.id).state === 'error') this.setStatus(row.id, 'on', '');
    this.version.update((n) => n + 1);
  }

  load(month: string): void {
    for (const row of this.connections()) {
      if (!row.enabled || this.status(row.id).state !== 'on') continue;
      const cached = this.cache()[row.id]?.[month];
      if (cached && Date.now() - cached.at < FRESH_FOR) continue;
      const key = `${row.id}:${month}:${this.epoch}`;
      if (this.inFlight.has(key)) continue;
      const epoch = this.epoch;
      const job = this.loadAccountMonth(row, month, epoch).finally(() => {
        this.inFlight.delete(key);
        this.loading.set(this.inFlight.size > 0);
      });
      this.inFlight.set(key, job);
      this.loading.set(true);
    }
  }

  byDay(month: string): Map<string, ShownGoogleItem[]> {
    const shown: ShownGoogleItem[] = [];
    for (const row of this.connections()) {
      if (!row.enabled || this.status(row.id).state !== 'on') continue;
      for (const item of this.cache()[row.id]?.[month]?.items ?? []) {
        const source = row.label && row.username ? `${row.label} (${row.username})` : row.username || row.label || 'Microsoft 365';
        shown.push({ ...item, tone: row.tone, source });
      }
    }
    const { from, to } = monthWindow(month);
    return itemsByDay(shown, from, to);
  }

  private async loadAccountMonth(row: MicrosoftConnection, month: string, epoch: number): Promise<void> {
    try {
      const client = await this.client(row);
      const account = this.account(client, row);
      if (!account) { if (epoch === this.epoch) this.setStatus(row.id, 'reconnect', 'Sign in to this account again.'); return; }
      const token = await client.acquireTokenSilent({ account, scopes: SCOPES });
      const range = monthWindow(month);
      const params = new URLSearchParams({
        startDateTime: range.timeMin, endDateTime: range.timeMax, '$top': '100',
        '$select': 'id,subject,start,end,isAllDay,isCancelled,webLink,location',
      });
      let next = `https://graph.microsoft.com/v1.0/me/calendar/calendarView?${params}`;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const items: GoogleItem[] = [];
      for (let page = 0; next && page < MAX_PAGES; page++) {
        const response = await fetch(graphPageUrl(next), { headers: { Authorization: `Bearer ${token.accessToken}`, Prefer: `outlook.timezone="${timezone}"` }, redirect: 'error' });
        if (response.status === 401) { if (epoch === this.epoch) this.setStatus(row.id, 'reconnect', 'Sign in to this account again.'); return; }
        if (!response.ok) throw new CalendarMessage(response.status === 403 ? 'Microsoft denied calendar access. Your organisation may need to approve this app.' : `Microsoft Calendar returned ${response.status}.`);
        const body = await response.json() as GraphPage;
        for (const raw of body.value ?? []) {
          const item = graphEvent(raw, row.id);
          if (item) items.push(item);
        }
        next = body['@odata.nextLink'] ?? '';
      }
      if (next) throw new CalendarMessage('This calendar has too many pages to load.');
      if (epoch !== this.epoch) return;
      this.cache.update((all) => ({ ...all, [row.id]: { ...(all[row.id] ?? {}), [month]: { at: Date.now(), items } } }));
    } catch (error) {
      if (epoch !== this.epoch) return;
      if (error instanceof InteractionRequiredAuthError) this.setStatus(row.id, 'reconnect', 'Microsoft needs you to sign in again.');
      else this.setStatus(row.id, 'error', this.errorText(error));
    }
  }

  private async restore(): Promise<void> {
    let stored: MicrosoftConnection[] | undefined;
    try {
      stored = await idbGet<MicrosoftConnection[]>(KEY);
    } catch {
      this.storageMessage.set('This browser could not read Microsoft account settings. Changes may not be saved.');
      return;
    }
    if (!Array.isArray(stored)) return;
    this.connections.set(stored.filter((r) => r && typeof r.id === 'string' && typeof r.clientId === 'string' && validTenant(r.tenant || 'organizations')));
    await Promise.all(this.connections().map(async (row) => {
      if (!row.homeAccountId || !validClientId(row.clientId)) return;
      try {
        const account = this.account(await this.client(row), row);
        this.setStatus(row.id, account ? 'on' : 'reconnect', account ? '' : 'Sign in to this account again.');
      } catch { this.setStatus(row.id, 'reconnect', 'Sign in to this account again.'); }
    }));
    this.version.update((n) => n + 1);
  }

  private account(client: PublicClientApplication, row: MicrosoftConnection): AccountInfo | null {
    return client.getAccount({ homeAccountId: row.homeAccountId, localAccountId: row.localAccountId, realm: row.accountTenant });
  }

  private client(row: MicrosoftConnection): Promise<PublicClientApplication> {
    const key = `${row.clientId}:${row.tenant}`;
    let promise = this.clients.get(key);
    if (!promise) {
      const app = new PublicClientApplication({
        auth: { clientId: row.clientId, authority: `https://login.microsoftonline.com/${row.tenant}`, redirectUri: this.redirectUri },
        cache: { cacheLocation: 'sessionStorage' },
      });
      promise = app.initialize().then(() => app);
      this.clients.set(key, promise);
      void promise.catch(() => this.clients.delete(key));
    }
    return promise;
  }

  private setStatus(id: string, state: State, message: string): void {
    this.statuses.update((all) => ({ ...all, [id]: { state, message } }));
  }
  private save(rows: MicrosoftConnection[]): void {
    this.connections.set(rows);
    this.saving = this.saving.then(() => idbSet(KEY, rows)).then(() => {
      this.storageMessage.set('');
    }).catch(() => {
      this.storageMessage.set('This browser could not save Microsoft account settings. They may be lost when you close the page.');
    });
  }
  private errorText(error: unknown): string {
    if (error instanceof CalendarMessage) return error.message;
    if (error instanceof Error && /AADSTS\d+/i.test(error.message)) return `Microsoft sign-in failed (${error.message.match(/AADSTS\d+/i)?.[0]}). Check the app registration and organisation approval.`;
    return 'Microsoft Calendar could not connect. Check your sign-in, app registration, and network connection.';
  }
}
