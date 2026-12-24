import { Injectable, computed, signal } from '@angular/core';
import { Tone } from '../domain/model';
import { idbGet, idbSet } from '../storage/idb';
import {
  CLIENT_ID_PATTERN, DEFAULT_GOOGLE, GOOGLE_SCOPES, GoogleCalendarRow, GoogleItem, GoogleSettings, RawCalendar, RawEvent, RawTask, RawTaskList,
  ShownGoogleItem, calendarRows, cleanSettings, eventItem, itemsByDay, monthWindow, taskItem,
} from './google-calendar';

/**
 * setup: no client ID yet · off: not connected · connecting: the Google window is open
 * on: connected · reconnect: Google needs you to sign in again · error: the last call did not work
 */
export type GoogleStatus = 'setup' | 'off' | 'connecting' | 'on' | 'reconnect' | 'error';

/* The parts of Google Identity Services the planner uses. */
interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string; scope?: string; }
interface TokenClient { requestAccessToken(options?: { prompt?: string }): void; }
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string; scope: string; include_granted_scopes?: boolean;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }): TokenClient;
      hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
}

const SETTINGS_KEY = 'google-settings';
const TOKEN_KEY = 'google-token';
const GIS_URL = 'https://accounts.google.com/gsi/client';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
/** A month is fetched again after this long, or when you come back to the tab. */
const FRESH_FOR = 5 * 60 * 1000;

class GoogleAuthError extends Error {}

/**
 * Shows your Google Calendar events and Google Tasks in the planner, read-only.
 * Sign-in runs fully in the browser with Google's own window: no server, no password in this app.
 * The access token lasts about an hour and is kept for this tab only. Events are never copied into Excel.
 */
@Injectable({ providedIn: 'root' })
export class GoogleCalendarService {
  readonly settings = signal<GoogleSettings>(DEFAULT_GOOGLE);
  readonly status = signal<GoogleStatus>('setup');
  readonly message = signal('');
  readonly loading = signal(false);
  /** Changes whenever cached months should be fetched again. Calendar blocks watch it. */
  readonly version = signal(0);
  readonly origin = typeof location === 'undefined' ? '' : location.origin;
  readonly shownCalendars = computed(() => this.settings().calendars.filter((c) => c.on));
  readonly ready: Promise<void>;

  private readonly months = signal<Record<string, { at: number; items: GoogleItem[] }>>({});
  private readonly inFlight = new Map<string, Promise<void>>();
  private taskLists: RawTaskList[] | null = null;
  private token = '';
  private expires = 0;
  private gis?: Gis;
  private gisLoading?: Promise<Gis>;
  private client?: TokenClient;
  private clientFor = '';
  private waiting?: { resolve: (r: TokenResponse) => void; reject: (e: Error) => void };

  constructor() {
    this.ready = this.restore();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.markStale();
      });
    }
  }

  /* ---------------------------------------------------------------- settings */

  setClientId(value: string): boolean {
    const clientId = value.trim();
    if (clientId && !CLIENT_ID_PATTERN.test(clientId)) {
      this.message.set('That does not look like a Google client ID. It ends with .apps.googleusercontent.com.');
      return false;
    }
    if (clientId === this.settings().clientId) return true;
    this.forgetToken();
    this.client = undefined;
    this.months.set({});
    this.save({ clientId, wanted: false, calendars: [] });
    this.message.set('');
    this.status.set(clientId ? 'off' : 'setup');
    if (clientId) void this.loadGis().catch(() => undefined);
    return true;
  }

  setCalendar(id: string, patch: Partial<Pick<GoogleCalendarRow, 'on' | 'tone'>>): void {
    const turnedOn = patch.on === true && !this.settings().calendars.find((c) => c.id === id)?.on;
    this.save({ calendars: this.settings().calendars.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
    if (turnedOn) this.refresh();
  }

  setTasks(on: boolean): void {
    this.save({ tasks: on });
    if (on) this.refresh();
  }

  setTaskTone(tone: Tone): void {
    this.save({ taskTone: tone });
  }

  /* -------------------------------------------------------------- connection */

  /** Opens Google's sign-in window. Call it straight from a click, or the browser may block the window. */
  async connect(): Promise<void> {
    const { clientId, wanted } = this.settings();
    if (!clientId) {
      this.status.set('setup');
      this.message.set('Add your Google client ID first.');
      return;
    }
    const before = this.status();
    this.status.set('connecting');
    this.message.set('');
    try {
      const gis = this.gis ?? (await this.loadGis());
      const client = this.tokenClient(gis, clientId);
      const answer = new Promise<TokenResponse>((resolve, reject) => (this.waiting = { resolve, reject }));
      client.requestAccessToken({ prompt: wanted ? '' : 'consent' });
      const response = await answer;
      this.keepToken(response);
      const tasksGranted = gis.accounts.oauth2.hasGrantedAllScopes(response, GOOGLE_SCOPES.tasks);
      this.save({ wanted: true, tasks: this.settings().tasks && tasksGranted });
      if (!tasksGranted) this.message.set('Google Tasks were not shared, so only calendar events are shown.');
      this.status.set('on');
      await this.loadCalendars();
      this.refresh();
    } catch (error) {
      this.status.set(before === 'on' || before === 'reconnect' ? 'reconnect' : 'off');
      this.message.set(error instanceof Error ? error.message : 'Google sign-in did not finish.');
    }
  }

  disconnect(): void {
    const token = this.token;
    if (token && this.gis) this.gis.accounts.oauth2.revoke(token);
    this.forgetToken();
    this.months.set({});
    this.taskLists = null;
    this.save({ wanted: false });
    this.message.set('');
    this.status.set(this.settings().clientId ? 'off' : 'setup');
  }

  /** Fetch every month again (for example after you add an event in Google). */
  refresh(): void {
    this.months.update((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, at: 0 }])));
    this.taskLists = null;
    this.version.update((v) => v + 1);
    if (this.status() === 'error' && this.hasToken()) this.status.set('on');
  }

  /* ------------------------------------------------------------------ events */

  /** Loads the six weeks shown for a month, unless they were loaded a moment ago. */
  load(month: string): Promise<void> {
    if (this.status() !== 'on') return Promise.resolve();
    const cached = this.months()[month];
    if (cached && Date.now() - cached.at < FRESH_FOR) return Promise.resolve();
    const running = this.inFlight.get(month);
    if (running) return running;
    const job = this.fetchMonth(month).finally(() => {
      this.inFlight.delete(month);
      this.loading.set(this.inFlight.size > 0);
    });
    this.inFlight.set(month, job);
    this.loading.set(true);
    return job;
  }

  /** Google items for the month view, by day, with their colour and source name. Hidden calendars are left out. */
  byDay(month: string): Map<string, ShownGoogleItem[]> {
    const cached = this.months()[month];
    if (!cached) return new Map();
    const settings = this.settings();
    const calendars = new Map(settings.calendars.map((c) => [c.id, c]));
    const shown: ShownGoogleItem[] = [];
    for (const item of cached.items) {
      if (item.kind === 'task') {
        if (settings.tasks) shown.push({ ...item, tone: settings.taskTone, source: 'Google Tasks' });
        continue;
      }
      const calendar = calendars.get(item.sourceId);
      if (calendar?.on) shown.push({ ...item, tone: calendar.tone, source: calendar.name });
    }
    const { from, to } = monthWindow(month);
    return itemsByDay(shown, from, to);
  }

  private async fetchMonth(month: string): Promise<void> {
    const range = monthWindow(month);
    const settings = this.settings();
    const jobs: Promise<GoogleItem[]>[] = settings.calendars.filter((c) => c.on).map(async (calendar) => {
      const query = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', timeMin: range.timeMin, timeMax: range.timeMax, maxResults: '250' });
      const raw = await this.allPages<RawEvent>(`${CALENDAR_API}/calendars/${encodeURIComponent(calendar.id)}/events`, query);
      return raw.map((e) => eventItem(e, calendar.id)).filter((e): e is GoogleItem => e !== null);
    });
    if (settings.tasks) jobs.push(this.fetchTasks(range.dueMin, range.dueMax));
    const results = await Promise.allSettled(jobs);
    const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) {
      if (failed.reason instanceof GoogleAuthError) return;
      this.status.set('error');
      this.message.set(failed.reason instanceof Error ? failed.reason.message : 'Google did not answer.');
    }
    this.months.update((m) => ({ ...m, [month]: { at: failed ? 0 : Date.now(), items } }));
  }

  private async fetchTasks(dueMin: string, dueMax: string): Promise<GoogleItem[]> {
    if (!this.taskLists) this.taskLists = await this.allPages<RawTaskList>(`${TASKS_API}/users/@me/lists`, new URLSearchParams({ maxResults: '100' }));
    const lists = this.taskLists.filter((l): l is RawTaskList & { id: string } => Boolean(l.id));
    const perList = await Promise.all(lists.map(async (list) => {
      const query = new URLSearchParams({ dueMin, dueMax, showCompleted: 'true', showHidden: 'true', maxResults: '100' });
      const raw = await this.allPages<RawTask>(`${TASKS_API}/lists/${encodeURIComponent(list.id)}/tasks`, query);
      return raw.map((t) => taskItem(t, list.id)).filter((t): t is GoogleItem => t !== null);
    }));
    return perList.flat();
  }

  private async loadCalendars(): Promise<void> {
    const raw = await this.allPages<RawCalendar>(`${CALENDAR_API}/users/me/calendarList`, new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' }));
    this.save({ calendars: calendarRows(raw, this.settings().calendars) });
  }

  /** Follows nextPageToken until Google has sent everything (capped at 10 pages). */
  private async allPages<T>(url: string, query: URLSearchParams): Promise<T[]> {
    const items: T[] = [];
    let pageToken = '';
    for (let page = 0; page < 10; page++) {
      if (pageToken) query.set('pageToken', pageToken);
      const body = await this.get<{ items?: T[]; nextPageToken?: string }>(`${url}?${query}`);
      items.push(...(body.items ?? []));
      pageToken = body.nextPageToken ?? '';
      if (!pageToken) break;
    }
    return items;
  }

  private async get<T>(url: string): Promise<T> {
    if (!this.hasToken()) throw this.needsSignIn();
    const response = await fetch(url, { headers: { Authorization: `Bearer ${this.token}` } });
    if (response.status === 401) throw this.needsSignIn();
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      const detail = body.error?.message ?? `Google answered ${response.status}.`;
      throw new Error(response.status === 403 ? `${detail} Check that the Google Calendar API and Google Tasks API are turned on for your project.` : detail);
    }
    return (await response.json()) as T;
  }

  /* -------------------------------------------------------------- internals */

  private async restore(): Promise<void> {
    const saved = await idbGet<GoogleSettings>(SETTINGS_KEY).catch(() => undefined);
    this.settings.set(cleanSettings(saved));
    try {
      const kept = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { token?: string; expires?: number } | null;
      if (kept?.token && Number(kept.expires) > Date.now()) {
        this.token = kept.token;
        this.expires = Number(kept.expires);
      }
    } catch {
      // No session storage (private mode or tests): sign in again when needed.
    }
    const { clientId, wanted } = this.settings();
    this.status.set(!clientId ? 'setup' : !wanted ? 'off' : this.hasToken() ? 'on' : 'reconnect');
    if (clientId) void this.loadGis().catch(() => undefined);
    if (this.status() === 'on') this.version.update((v) => v + 1);
  }

  private save(patch: Partial<GoogleSettings>): void {
    this.settings.update((s) => ({ ...s, ...patch }));
    void idbSet(SETTINGS_KEY, this.settings()).catch(() => undefined);
  }

  private markStale(): void {
    if (this.status() === 'on' && !this.hasToken()) {
      this.status.set('reconnect');
      return;
    }
    if (this.status() === 'on') this.refresh();
  }

  private hasToken(): boolean {
    return Boolean(this.token) && Date.now() < this.expires;
  }

  private needsSignIn(): GoogleAuthError {
    this.forgetToken();
    this.status.set('reconnect');
    this.message.set('Google needs you to sign in again.');
    return new GoogleAuthError('Google needs you to sign in again.');
  }

  private keepToken(response: TokenResponse): void {
    if (!response.access_token) throw new Error('Google did not send access.');
    this.token = response.access_token;
    // Ask again a minute early, so a call never fails half way.
    this.expires = Date.now() + (Number(response.expires_in) || 3600) * 1000 - 60_000;
    try {
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: this.token, expires: this.expires }));
    } catch {
      // Kept in memory only.
    }
  }

  private forgetToken(): void {
    this.token = '';
    this.expires = 0;
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing kept.
    }
  }

  private tokenClient(gis: Gis, clientId: string): TokenClient {
    if (this.client && this.clientFor === clientId) return this.client;
    this.client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `${GOOGLE_SCOPES.calendar} ${GOOGLE_SCOPES.tasks}`,
      include_granted_scopes: true,
      callback: (response) => {
        const waiting = this.waiting;
        this.waiting = undefined;
        if (response.error) waiting?.reject(new Error(response.error_description || `Google sign-in stopped (${response.error}).`));
        else waiting?.resolve(response);
      },
      error_callback: (error) => {
        const waiting = this.waiting;
        this.waiting = undefined;
        waiting?.reject(new Error(error.type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow pop-ups for this site and try again.' : 'The Google window was closed before you finished.'));
      },
    });
    this.clientFor = clientId;
    return this.client;
  }

  /** Loads Google's sign-in script once, only when you use Google Calendar. */
  private loadGis(): Promise<Gis> {
    const existing = (globalThis as { google?: Gis }).google;
    if (existing?.accounts?.oauth2) return Promise.resolve((this.gis = existing));
    if (typeof document === 'undefined') return Promise.reject(new Error('Google sign-in needs a browser.'));
    this.gisLoading ??= new Promise<Gis>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_URL;
      script.async = true;
      script.onload = () => {
        const google = (globalThis as { google?: Gis }).google;
        if (google?.accounts?.oauth2) resolve((this.gis = google));
        else reject(new Error('Google sign-in did not load.'));
      };
      script.onerror = () => {
        this.gisLoading = undefined;
        reject(new Error('Could not reach Google. Check your internet connection.'));
      };
      document.head.appendChild(script);
    });
    return this.gisLoading;
  }
}
