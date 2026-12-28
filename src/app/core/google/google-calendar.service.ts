import { Injectable, computed, signal } from '@angular/core';
import { Tone, createId } from '../domain/model';
import { idbGet, idbSet } from '../storage/idb';
import {
  CLIENT_ID_PATTERN, DEFAULT_GOOGLE, GOOGLE_SCOPES, GoogleAccount, GoogleCalendarRow, GoogleItem, GoogleSettings, MAX_GOOGLE_ACCOUNTS,
  RawCalendar, RawEvent, RawTask, RawTaskList, ShownGoogleItem, calendarRows, cleanSettings, eventItem, itemsByDay, monthWindow, taskItem,
} from './google-calendar';
import { GoogleIdentity, GoogleTokenClient, GoogleTokenResponse, loadGoogleIdentity } from './google-identity';

/**
 * setup: no client ID yet · off: no account connected · connecting: the Google window is open
 * on: at least one account is connected · reconnect: an account needs you to sign in again · error: the last call did not work
 */
export type GoogleStatus = 'setup' | 'off' | 'connecting' | 'on' | 'reconnect' | 'error';
/** The state of one Google account. */
export type GoogleAccountState = 'off' | 'connecting' | 'on' | 'reconnect' | 'error';
export interface GoogleAccountStatus { state: GoogleAccountState; message: string; }

const SETTINGS_KEY = 'google-settings';
const TOKENS_KEY = 'google-tokens';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
/** A month is fetched again after this long, or when you come back to the tab. */
const FRESH_FOR = 5 * 60 * 1000;
const NEW_TASK_TONES: Tone[] = ['plum', 'rose', 'amber', 'teal', 'sage', 'blue', 'sand'];

class GoogleAuthError extends Error {}
class GoogleMessage extends Error {}

interface Token { token: string; expires: number; }

/**
 * Shows the Google Calendar events and Google Tasks of every Google account you connect, read-only.
 * Sign-in runs fully in the browser with Google's own window. Each account has its own access token,
 * which lasts about an hour and is kept for this tab only. Events are never copied into the sheet.
 */
@Injectable({ providedIn: 'root' })
export class GoogleCalendarService {
  readonly settings = signal<GoogleSettings>(DEFAULT_GOOGLE);
  readonly statuses = signal<Record<string, GoogleAccountStatus>>({});
  /** A message about the whole connection, such as a bad client ID. */
  readonly message = signal('');
  readonly loading = signal(false);
  /** Changes whenever cached months should be fetched again. Calendar blocks watch it. */
  readonly version = signal(0);
  readonly origin = typeof location === 'undefined' ? '' : location.origin;
  readonly accounts = computed(() => this.settings().accounts);
  /** True when at least one account can load events now. */
  readonly anyOn = computed(() => this.accounts().some((a) => this.accountStatus(a.id).state === 'on'));
  readonly connecting = computed(() => this.accounts().some((a) => this.accountStatus(a.id).state === 'connecting') || this.adding());
  readonly status = computed<GoogleStatus>(() => {
    if (!this.settings().clientId) return 'setup';
    const states = this.accounts().map((a) => this.accountStatus(a.id).state);
    if (this.connecting()) return 'connecting';
    if (states.includes('reconnect')) return 'reconnect';
    if (states.includes('on')) return 'on';
    if (states.includes('error')) return 'error';
    return 'off';
  });
  readonly shownCalendars = computed(() => this.accounts()
    .filter((a) => this.accountStatus(a.id).state === 'on')
    .flatMap((a) => a.calendars.filter((c) => c.on)));
  readonly ready: Promise<void>;

  /** Cached items per account, then per month. */
  private readonly months = signal<Record<string, Record<string, { at: number; items: GoogleItem[] }>>>({});
  private readonly adding = signal(false);
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly taskLists = new Map<string, RawTaskList[]>();
  private tokens: Record<string, Token> = {};
  private gis?: GoogleIdentity;
  private client?: GoogleTokenClient;
  private clientFor = '';
  private waiting?: { resolve: (r: GoogleTokenResponse) => void; reject: (e: Error) => void };

  constructor() {
    this.ready = this.restore();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.markStale();
      });
    }
  }

  accountStatus(id: string): GoogleAccountStatus {
    return this.statuses()[id] ?? { state: 'off', message: '' };
  }

  /* ---------------------------------------------------------------- settings */

  /** Sets the Google client ID. Your accounts are kept, but each one signs in again with the new ID. */
  setClientId(value: string): boolean {
    const clientId = value.trim();
    if (clientId && !CLIENT_ID_PATTERN.test(clientId)) {
      this.message.set('That does not look like a Google client ID. It ends with .apps.googleusercontent.com.');
      return false;
    }
    this.message.set('');
    if (clientId === this.settings().clientId) return true;
    this.client = undefined;
    for (const account of this.accounts()) this.forgetToken(account.id);
    this.months.set({});
    this.taskLists.clear();
    this.save({ clientId });
    for (const account of this.accounts()) {
      this.setStatus(account.id, clientId && account.wanted ? 'reconnect' : 'off', clientId && account.wanted ? 'Sign in again with the new client ID.' : '');
    }
    if (clientId) void this.loadGis().catch(() => undefined);
    return true;
  }

  setCalendar(accountId: string, calendarId: string, patch: Partial<Pick<GoogleCalendarRow, 'on' | 'tone'>>): void {
    const account = this.accounts().find((a) => a.id === accountId);
    const turnedOn = patch.on === true && !account?.calendars.find((c) => c.id === calendarId)?.on;
    this.updateAccount(accountId, (a) => ({ ...a, calendars: a.calendars.map((c) => (c.id === calendarId ? { ...c, ...patch } : c)) }));
    if (turnedOn) this.refresh();
  }

  setTasks(accountId: string, on: boolean): void {
    this.updateAccount(accountId, (a) => ({ ...a, tasks: on }));
    if (on) this.refresh();
  }

  setTaskTone(accountId: string, tone: Tone): void {
    this.updateAccount(accountId, (a) => ({ ...a, taskTone: tone }));
  }

  /* -------------------------------------------------------------- connection */

  /**
   * Opens Google's sign-in window. Call it straight from a click, or the browser may block the window.
   * With an account: signs that account in again. Without: signs in the first account that needs it,
   * or adds a new account when none does.
   */
  async connect(accountId?: string): Promise<void> {
    const target = accountId ?? this.accounts().find((a) => this.accountStatus(a.id).state === 'reconnect')?.id;
    if (target) return this.signInAccount(target);
    return this.addAccount();
  }

  /** Adds another Google account. Google asks which account to use. */
  async addAccount(): Promise<void> {
    if (!this.canSignIn() || this.connecting()) return;
    if (this.accounts().length >= MAX_GOOGLE_ACCOUNTS) {
      this.message.set(`You can connect up to ${MAX_GOOGLE_ACCOUNTS} Google accounts.`);
      return;
    }
    this.adding.set(true);
    this.message.set('');
    try {
      const { response, tasksGranted } = await this.requestToken({ prompt: 'select_account' });
      const token = this.tokenFrom(response);
      const calendars = await this.readCalendars(token.token);
      const email = calendars.find((c) => c.primary)?.id ?? '';
      const existing = email ? this.accounts().find((a) => a.email.toLowerCase() === email.toLowerCase()) : undefined;
      const id = existing?.id ?? createId('g');
      if (!existing) {
        const tone = NEW_TASK_TONES[this.accounts().length % NEW_TASK_TONES.length];
        this.save({ accounts: [...this.accounts(), { id, email, calendars: [], tasks: tasksGranted, taskTone: tone, wanted: true }] });
      }
      this.keepToken(id, token);
      this.updateAccount(id, (a) => ({ ...a, email: email || a.email, wanted: true, tasks: existing ? a.tasks && tasksGranted : tasksGranted, calendars: calendarRows(calendars, a.calendars) }));
      this.setStatus(id, 'on', existing ? 'This account was already connected. It is signed in again.' : tasksGranted ? '' : 'Google Tasks were not shared, so only calendar events are shown.');
      this.refresh();
    } catch (error) {
      this.message.set(this.errorText(error));
    } finally {
      this.adding.set(false);
    }
  }

  /** Disconnects one account from this planner. Its settings are kept, so you can sign in again later. */
  disconnect(accountId: string): void {
    const kept = this.tokens[accountId];
    if (kept?.token && this.gis) this.gis.accounts.oauth2.revoke(kept.token);
    this.forgetToken(accountId);
    this.dropCache(accountId);
    this.updateAccount(accountId, (a) => ({ ...a, wanted: false }));
    this.setStatus(accountId, 'off', '');
    this.version.update((v) => v + 1);
  }

  /** Removes one account and its settings from this planner. Nothing changes in Google. */
  remove(accountId: string): void {
    this.disconnect(accountId);
    this.save({ accounts: this.accounts().filter((a) => a.id !== accountId) });
    this.statuses.update((all) => {
      const copy = { ...all };
      delete copy[accountId];
      return copy;
    });
  }

  /** Fetch every month again (for example after you add an event in Google). */
  refresh(): void {
    this.months.update((all) => Object.fromEntries(Object.entries(all).map(([id, months]) => [id,
      Object.fromEntries(Object.entries(months).map(([month, batch]) => [month, { ...batch, at: 0 }]))])));
    this.taskLists.clear();
    for (const account of this.accounts()) {
      if (this.accountStatus(account.id).state === 'error' && this.hasToken(account.id)) this.setStatus(account.id, 'on', '');
    }
    this.version.update((v) => v + 1);
  }

  /* ------------------------------------------------------------------ events */

  /** Loads the six weeks shown for a month for every connected account, unless they were loaded a moment ago. */
  load(month: string): Promise<void> {
    const jobs: Promise<void>[] = [];
    for (const account of this.accounts()) {
      if (this.accountStatus(account.id).state !== 'on') continue;
      const cached = this.months()[account.id]?.[month];
      if (cached && Date.now() - cached.at < FRESH_FOR) continue;
      const key = `${account.id}|${month}`;
      const running = this.inFlight.get(key);
      if (running) {
        jobs.push(running);
        continue;
      }
      const job = this.fetchMonth(account, month).finally(() => {
        this.inFlight.delete(key);
        this.loading.set(this.inFlight.size > 0);
      });
      this.inFlight.set(key, job);
      this.loading.set(true);
      jobs.push(job);
    }
    return Promise.all(jobs).then(() => undefined);
  }

  /** Google items for the month view, by day, with their colour and source name. Hidden calendars are left out. */
  byDay(month: string): Map<string, ShownGoogleItem[]> {
    const accounts = this.accounts();
    const several = accounts.length > 1;
    const shown: ShownGoogleItem[] = [];
    for (const account of accounts) {
      if (this.accountStatus(account.id).state !== 'on') continue;
      const cached = this.months()[account.id]?.[month];
      if (!cached) continue;
      const calendars = new Map(account.calendars.map((c) => [c.id, c]));
      const who = several && account.email ? ` (${account.email})` : '';
      for (const item of cached.items) {
        if (item.kind === 'task') {
          if (account.tasks) shown.push({ ...item, tone: account.taskTone, source: `Google Tasks${who}` });
          continue;
        }
        const calendar = calendars.get(item.sourceId);
        if (calendar?.on) shown.push({ ...item, tone: calendar.tone, source: calendar.primary && several ? calendar.name : `${calendar.name}${who}` });
      }
    }
    const { from, to } = monthWindow(month);
    return itemsByDay(shown, from, to);
  }

  private async fetchMonth(account: GoogleAccount, month: string): Promise<void> {
    const range = monthWindow(month);
    const jobs: Promise<GoogleItem[]>[] = account.calendars.filter((c) => c.on).map(async (calendar) => {
      const query = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', timeMin: range.timeMin, timeMax: range.timeMax, maxResults: '250' });
      const raw = await this.allPages<RawEvent>(account.id, `${CALENDAR_API}/calendars/${encodeURIComponent(calendar.id)}/events`, query);
      return raw.map((e) => eventItem(e, calendar.id)).filter((e): e is GoogleItem => e !== null);
    });
    if (account.tasks) jobs.push(this.fetchTasks(account.id, range.dueMin, range.dueMax));
    const results = await Promise.allSettled(jobs);
    // The same calendar can be shared with two accounts, so every item ID includes its account.
    const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).map((item) => ({ ...item, id: `${account.id}:${item.id}` }));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) {
      if (failed.reason instanceof GoogleAuthError) return;
      this.setStatus(account.id, 'error', failed.reason instanceof Error ? failed.reason.message : 'Google did not answer.');
    }
    if (!this.accounts().some((a) => a.id === account.id)) return;
    this.months.update((all) => ({ ...all, [account.id]: { ...(all[account.id] ?? {}), [month]: { at: failed ? 0 : Date.now(), items } } }));
  }

  private async fetchTasks(accountId: string, dueMin: string, dueMax: string): Promise<GoogleItem[]> {
    let lists = this.taskLists.get(accountId);
    if (!lists) {
      lists = await this.allPages<RawTaskList>(accountId, `${TASKS_API}/users/@me/lists`, new URLSearchParams({ maxResults: '100' }));
      this.taskLists.set(accountId, lists);
    }
    const named = lists.filter((l): l is RawTaskList & { id: string } => Boolean(l.id));
    const perList = await Promise.all(named.map(async (list) => {
      const query = new URLSearchParams({ dueMin, dueMax, showCompleted: 'true', showHidden: 'true', maxResults: '100' });
      const raw = await this.allPages<RawTask>(accountId, `${TASKS_API}/lists/${encodeURIComponent(list.id)}/tasks`, query);
      return raw.map((t) => taskItem(t, list.id)).filter((t): t is GoogleItem => t !== null);
    }));
    return perList.flat();
  }

  /** Follows nextPageToken until Google has sent everything (capped at 10 pages). */
  private async allPages<T>(accountId: string, url: string, query: URLSearchParams, token?: string): Promise<T[]> {
    const items: T[] = [];
    let pageToken = '';
    for (let page = 0; page < 10; page++) {
      if (pageToken) query.set('pageToken', pageToken);
      const body = await this.get<{ items?: T[]; nextPageToken?: string }>(accountId, `${url}?${query}`, token);
      items.push(...(body.items ?? []));
      pageToken = body.nextPageToken ?? '';
      if (!pageToken) break;
    }
    return items;
  }

  /** Reads the calendar list with a fresh token. The main calendar's ID is the account's email. */
  private readCalendars(token: string): Promise<RawCalendar[]> {
    return this.allPages<RawCalendar>('', `${CALENDAR_API}/users/me/calendarList`, new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' }), token);
  }

  private async get<T>(accountId: string, url: string, fixedToken?: string): Promise<T> {
    const token = fixedToken ?? (this.hasToken(accountId) ? this.tokens[accountId].token : '');
    if (!token) throw this.needsSignIn(accountId);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw fixedToken ? new GoogleMessage('Google did not accept the sign-in. Try again.') : this.needsSignIn(accountId);
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      const detail = body.error?.message ?? `Google answered ${response.status}.`;
      throw new GoogleMessage(response.status === 403 ? `${detail} Check that the Google Calendar API and Google Tasks API are turned on for your project.` : detail);
    }
    return (await response.json()) as T;
  }

  /* -------------------------------------------------------------- internals */

  private async signInAccount(accountId: string): Promise<void> {
    const account = this.accounts().find((a) => a.id === accountId);
    if (!account || !this.canSignIn() || this.connecting()) return;
    const before = this.accountStatus(accountId).state;
    this.setStatus(accountId, 'connecting', 'Finish signing in in the Google window.');
    this.message.set('');
    try {
      const { response, tasksGranted } = await this.requestToken({ prompt: account.wanted ? '' : 'consent', login_hint: account.email || undefined });
      const token = this.tokenFrom(response);
      const calendars = await this.readCalendars(token.token);
      const email = calendars.find((c) => c.primary)?.id ?? '';
      if (account.email && email && email.toLowerCase() !== account.email.toLowerCase()) {
        throw new GoogleMessage(`You signed in as ${email}. Choose ${account.email} for this account, or use "Add Google account".`);
      }
      if (!this.accounts().some((a) => a.id === accountId)) return;
      this.keepToken(accountId, token);
      this.updateAccount(accountId, (a) => ({ ...a, email: email || a.email, wanted: true, tasks: a.tasks && tasksGranted, calendars: calendarRows(calendars, a.calendars) }));
      this.setStatus(accountId, 'on', tasksGranted ? '' : 'Google Tasks were not shared, so only calendar events are shown.');
      this.refresh();
    } catch (error) {
      if (!this.accounts().some((a) => a.id === accountId)) return;
      const state = before === 'on' || before === 'reconnect' ? 'reconnect' : 'off';
      this.setStatus(accountId, state, this.errorText(error));
    }
  }

  private canSignIn(): boolean {
    if (this.settings().clientId) return true;
    this.message.set('Add your Google client ID first.');
    return false;
  }

  private async requestToken(options: { prompt: string; login_hint?: string }): Promise<{ response: GoogleTokenResponse; tasksGranted: boolean }> {
    const clientId = this.settings().clientId;
    const gis = this.gis ?? (await this.loadGis());
    const client = this.tokenClient(gis, clientId);
    const answer = new Promise<GoogleTokenResponse>((resolve, reject) => (this.waiting = { resolve, reject }));
    client.requestAccessToken(options.login_hint ? options : { prompt: options.prompt });
    const response = await answer;
    return { response, tasksGranted: gis.accounts.oauth2.hasGrantedAllScopes(response, GOOGLE_SCOPES.tasks) };
  }

  private async restore(): Promise<void> {
    const saved = await idbGet<unknown>(SETTINGS_KEY).catch(() => undefined);
    this.settings.set(cleanSettings(saved));
    try {
      const kept = JSON.parse(sessionStorage.getItem(TOKENS_KEY) ?? 'null') as Record<string, Partial<Token>> | null;
      for (const [id, value] of Object.entries(kept ?? {})) {
        if (value?.token && Number(value.expires) > Date.now()) this.tokens[id] = { token: value.token, expires: Number(value.expires) };
      }
      // The token of the old single account, from an earlier version.
      const legacy = JSON.parse(sessionStorage.getItem('google-token') ?? 'null') as Partial<Token> | null;
      if (legacy?.token && Number(legacy.expires) > Date.now() && this.accounts()[0]?.id === 'g-1' && !this.tokens['g-1']) {
        this.tokens['g-1'] = { token: legacy.token, expires: Number(legacy.expires) };
      }
      sessionStorage.removeItem('google-token');
    } catch {
      // No session storage (private mode or tests): sign in again when needed.
    }
    const { clientId } = this.settings();
    for (const account of this.accounts()) {
      const state: GoogleAccountState = !clientId || !account.wanted ? 'off' : this.hasToken(account.id) ? 'on' : 'reconnect';
      this.setStatus(account.id, state, state === 'reconnect' ? 'Google sign-in lasts about an hour. Sign in again to see events.' : '');
    }
    if (clientId) void this.loadGis().catch(() => undefined);
    if (this.anyOn()) this.version.update((v) => v + 1);
  }

  private save(patch: Partial<GoogleSettings>): void {
    this.settings.update((s) => ({ ...s, ...patch }));
    void idbSet(SETTINGS_KEY, this.settings()).catch(() => undefined);
  }

  private updateAccount(id: string, change: (account: GoogleAccount) => GoogleAccount): void {
    this.save({ accounts: this.accounts().map((a) => (a.id === id ? change(a) : a)) });
  }

  private setStatus(id: string, state: GoogleAccountState, message: string): void {
    this.statuses.update((all) => ({ ...all, [id]: { state, message } }));
  }

  private dropCache(accountId: string): void {
    this.months.update((all) => {
      const copy = { ...all };
      delete copy[accountId];
      return copy;
    });
    this.taskLists.delete(accountId);
  }

  private markStale(): void {
    let stale = false;
    for (const account of this.accounts()) {
      if (this.accountStatus(account.id).state !== 'on') continue;
      if (!this.hasToken(account.id)) this.needsSignIn(account.id);
      else stale = true;
    }
    if (stale) this.refresh();
  }

  private hasToken(accountId: string): boolean {
    const kept = this.tokens[accountId];
    return Boolean(kept?.token) && Date.now() < kept.expires;
  }

  private needsSignIn(accountId: string): GoogleAuthError {
    this.forgetToken(accountId);
    if (accountId) this.setStatus(accountId, 'reconnect', 'Google needs you to sign in again.');
    return new GoogleAuthError('Google needs you to sign in again.');
  }

  private tokenFrom(response: GoogleTokenResponse): Token {
    if (!response.access_token) throw new GoogleMessage('Google did not send access.');
    // Ask again a minute early, so a call never fails half way.
    return { token: response.access_token, expires: Date.now() + (Number(response.expires_in) || 3600) * 1000 - 60_000 };
  }

  private keepToken(accountId: string, token: Token): void {
    this.tokens[accountId] = token;
    this.storeTokens();
  }

  private forgetToken(accountId: string): void {
    delete this.tokens[accountId];
    this.storeTokens();
  }

  private storeTokens(): void {
    try {
      sessionStorage.setItem(TOKENS_KEY, JSON.stringify(this.tokens));
    } catch {
      // Kept in memory only.
    }
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.message : 'Google sign-in did not finish.';
  }

  private tokenClient(gis: GoogleIdentity, clientId: string): GoogleTokenClient {
    if (this.client && this.clientFor === clientId) return this.client;
    this.client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `${GOOGLE_SCOPES.calendar} ${GOOGLE_SCOPES.tasks}`,
      include_granted_scopes: true,
      callback: (response) => {
        const waiting = this.waiting;
        this.waiting = undefined;
        if (response.error) waiting?.reject(new GoogleMessage(response.error_description || `Google sign-in stopped (${response.error}).`));
        else waiting?.resolve(response);
      },
      error_callback: (error) => {
        const waiting = this.waiting;
        this.waiting = undefined;
        waiting?.reject(new GoogleMessage(error.type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow pop-ups for this site and try again.' : 'The Google window was closed before you finished.'));
      },
    });
    this.clientFor = clientId;
    return this.client;
  }

  /** Loads Google's sign-in script once, only when you use Google Calendar. */
  private async loadGis(): Promise<GoogleIdentity> {
    this.gis = await loadGoogleIdentity();
    return this.gis;
  }
}
