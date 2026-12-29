import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { PlannerData } from '../domain/model';
import { XlsxLib, decodeWorkbook, encodeWorkbook } from '../storage/excel-codec';
import { idbDelete, idbGet, idbSet } from '../storage/idb';
import { DEFAULT_PROFILE, PlannerStore } from '../storage/planner-store.service';
import { GoogleCalendarService } from './google-calendar.service';
import { GoogleTokenClient, GoogleTokenResponse, loadGoogleIdentity } from './google-identity';
import { clearOwnerSheetTab, loadOwnerSheetTab, saveOwnerSheetTab } from './owner-sheet-tab';
import {
  RemoteTab, SHEETS_API, SHEETS_SCOPE, Tab, plannerTabs, pushRequests, sheetUrl, sheetsError, spreadsheetIdFrom,
  tabsFromWorkbook, tabsHash, wholeTab, workbookFromTabs,
} from './google-sheets';

/**
 * off: no sheet linked · connecting: signing in or reading the sheet · choose: both sides changed, you pick one
 * saving · saved · waiting: Google was busy, trying again · reconnect: sign in again · error: the last call failed
 */
export type SheetsStatus = 'off' | 'connecting' | 'choose' | 'saving' | 'saved' | 'waiting' | 'reconnect' | 'error';

interface SheetsLink {
  spreadsheetId: string;
  title: string;
  /** Fingerprint of the planner tabs at the last save or load. Empty until the first sync. */
  lastHash: string;
  /** True when this browser has changes the sheet does not have yet. */
  dirty: boolean;
}

interface RemoteState {
  title: string;
  tabs: RemoteTab[];
  values: Tab[];
  owned: string[];
  hash: string;
  data: PlannerData | null;
  records: number;
}

export interface SheetsChoice { remote: PlannerData; remoteRecords: number; localRecords: number; }

const LINK_KEY = 'gsheets-link';
export const OWNER_SHEET = 'https://docs.google.com/spreadsheets/d/11fnLihUayBPFJf82eKTMjtDDgAIb4R7mDvoBynOmPkg/edit';
const TOKEN_KEY = 'gsheets-token';
const SAVE_DELAY = 1500;
const RETRY_DELAY = 15000;

class SheetsHttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/**
 * Makes a Google Sheet the planner's data source. Every change is saved in this browser first
 * (so nothing is lost offline), then written to the sheet a moment later in one atomic update.
 * Edits made in Google Sheets are read back when you return to the tab. If both sides changed,
 * you choose which one to keep. Sign-in runs in the browser with Google's own window: no server.
 */
@Injectable({ providedIn: 'root' })
export class GoogleSheetsSyncService {
  private readonly store = inject(PlannerStore);
  private readonly google = inject(GoogleCalendarService);

  readonly status = signal<SheetsStatus>('off');
  readonly message = signal('');
  readonly title = signal('');
  readonly spreadsheetId = signal('');
  readonly lastSaved = signal<Date | null>(null);
  readonly choice = signal<SheetsChoice | null>(null);
  readonly linked = computed(() => this.status() !== 'off');
  readonly url = computed(() => (this.spreadsheetId() ? sheetUrl(this.spreadsheetId()) : ''));
  readonly clientId = computed(() => this.google.settings().clientId);

  /** Swappable in tests. */
  fetcher: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init);
  /** Opens Google's sign-in window and returns an access token. Swappable in tests. */
  authorize: (prompt: string) => Promise<GoogleTokenResponse> = (prompt) => this.signInWithGoogle(prompt);

  private link: SheetsLink | null = null;
  private token = '';
  private expires = 0;
  private client?: GoogleTokenClient;
  private clientFor = '';
  private waiting?: { resolve: (r: GoogleTokenResponse) => void; reject: (e: Error) => void };
  private timer?: ReturnType<typeof setTimeout>;
  private writing: Promise<void> = Promise.resolve();
  private skipNext = false;
  private libPromise?: Promise<XlsxLib>;
  /** The planner as it was at the last save or load, to spot edits before the change effect runs. */
  private synced: PlannerData | null = null;
  private ownerLogin = false;
  private ownerAccount = '';

  constructor() {
    effect(() => {
      const data = this.store.data();
      untracked(() => {
        if (!data || !this.link || this.store.session() === 'guest') return;
        if (this.skipNext) {
          this.skipNext = false;
          return;
        }
        this.markDirty();
        if (['reconnect', 'choose', 'connecting'].includes(this.status())) return;
        this.schedule(SAVE_DELAY);
      });
    });
    if (typeof document !== 'undefined') {
      const onReturn = () => {
        if (document.visibilityState === 'visible') void this.pullIfChanged();
      };
      document.addEventListener('visibilitychange', onReturn);
      inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onReturn));
    }
  }

  /* --------------------------------------------------------------- lifecycle */

  /** Set only after the planner server confirms the owner session. */
  setOwnerAccount(username: string): void {
    this.ownerAccount = username.trim().toLowerCase();
  }

  /** Forget the stored access token without affecting the separate legacy connection. */
  clearOwnerTab(): void {
    try { clearOwnerSheetTab(sessionStorage); } catch { /* storage unavailable */ }
  }

  private rememberOwnerTab(owner: string, clientId: string): void {
    if (this.store.session() !== 'owner' || this.ownerAccount !== owner || this.google.settings().clientId !== clientId || !this.link || !this.hasToken()) return;
    try {
      saveOwnerSheetTab(sessionStorage, { owner, clientId, sheetId: this.link.spreadsheetId, token: this.token, expires: this.expires });
    } catch { /* the planner still works until this tab reloads */ }
  }

  /** Reload only after the server has confirmed the owner and their saved settings. */
  async restoreOwner(): Promise<boolean> {
    if (this.store.session() !== 'owner' || this.ownerLogin || this.linked()) return false;
    const owner = this.ownerAccount;
    const clientId = this.google.settings().clientId;
    const spreadsheetId = spreadsheetIdFrom(OWNER_SHEET);
    let saved = null;
    try { saved = loadOwnerSheetTab(sessionStorage, owner, clientId, spreadsheetId); } catch { /* storage unavailable */ }
    if (!saved) return false;
    this.ownerLogin = true;
    this.status.set('connecting');
    this.message.set('');
    this.token = saved.token;
    this.expires = saved.expires;
    this.link = { spreadsheetId, title: '', lastHash: '', dirty: false };
    try {
      const remote = await this.read();
      if (this.store.session() !== 'owner' || this.ownerAccount !== owner || this.google.settings().clientId !== clientId) {
        this.clearOwnerTab();
        throw new Error('Sign in to Life Planner again.');
      }
      if (!remote.data) throw new Error('The Google Sheet has no planner layout. No data was written.');
      this.spreadsheetId.set(spreadsheetId);
      this.useRemote(remote, 'Loaded your planner from Google Sheets.');
      return true;
    } catch (error) {
      if (error instanceof SheetsHttpError && (error.status === 401 || error.status === 403)) this.clearOwnerTab();
      this.link = null;
      this.token = '';
      this.expires = 0;
      this.status.set('off');
      this.message.set(error instanceof Error ? error.message : 'Could not open the planner.');
      return false;
    } finally {
      this.ownerLogin = false;
    }
  }

  /** Connect the signed-in planner owner to the private sheet. Google enforces sheet permissions. */
  async openOwner(): Promise<boolean> {
    if (this.store.session() !== 'owner' || this.ownerLogin || this.linked()) return false;
    this.ownerLogin = true;
    const owner = this.ownerAccount;
    const clientId = this.google.settings().clientId;
    this.clearOwnerTab();
    this.status.set('connecting');
    this.message.set('');
    try {
      await this.signIn('select_account');
      const spreadsheetId = spreadsheetIdFrom(OWNER_SHEET);
      this.link = { spreadsheetId, title: '', lastHash: '', dirty: false };
      const remote = await this.read();
      if (this.store.session() !== 'owner' || this.ownerAccount !== owner || this.google.settings().clientId !== clientId) throw new Error('Sign in to Life Planner again.');
      if (!remote.data) throw new Error('The Google Sheet has no planner layout. No data was written.');
      this.spreadsheetId.set(spreadsheetId);
      this.useRemote(remote, 'Loaded your planner from Google Sheets.');
      this.rememberOwnerTab(owner, clientId);
      return true;
    } catch (error) {
      this.link = null;
      this.forgetToken();
      this.status.set('off');
      this.message.set(error instanceof Error ? error.message : 'Could not open the planner.');
      return false;
    } finally {
      this.ownerLogin = false;
    }
  }

  async leaveSession(beforeOwnerExit?: () => Promise<void>): Promise<void> {
    if (this.store.session() === 'owner') {
      if (this.ownerLogin) throw new Error('Wait for Google Sheets to finish connecting.');
      if (this.localChanges()) {
        await this.flush();
        if (this.status() !== 'saved' || this.localChanges()) return;
      }
      await beforeOwnerExit?.();
      await this.unlink();
    }
    this.store.beginSession('landing');
  }

  /** Called at start-up: finds the linked sheet. Google may need you to sign in again. */
  async restore(): Promise<void> {
    if (this.store.session() !== 'legacy') return;
    const saved = await idbGet<SheetsLink>(LINK_KEY).catch(() => undefined);
    if (!saved?.spreadsheetId) return;
    this.link = { ...saved };
    this.spreadsheetId.set(saved.spreadsheetId);
    this.title.set(saved.title);
    try {
      const kept = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { token?: string; expires?: number } | null;
      if (kept?.token && Number(kept.expires) > Date.now()) {
        this.token = kept.token;
        this.expires = Number(kept.expires);
      }
    } catch {
      // No session storage: sign in again when needed.
    }
    if (!this.hasToken()) {
      this.needsSignIn();
      return;
    }
    try {
      await this.sync();
    } catch (error) {
      this.fail(error);
    }
  }

  /** Links a sheet (link or ID). Call it straight from a click, so the Google window is not blocked. */
  async connect(input: string): Promise<boolean> {
    if (this.store.session() !== 'legacy') return false;
    const spreadsheetId = spreadsheetIdFrom(input);
    if (!spreadsheetId) {
      this.message.set('Paste the link of your Google Sheet. It looks like https://docs.google.com/spreadsheets/d/…/edit');
      return false;
    }
    if (!this.store.data()) {
      this.message.set('Start your planner first, then link the sheet.');
      return false;
    }
    const sameSheet = this.link?.spreadsheetId === spreadsheetId;
    this.status.set('connecting');
    this.message.set('');
    try {
      await this.signIn(sameSheet ? '' : 'consent');
      if (!sameSheet) {
        this.link = { spreadsheetId, title: '', lastHash: '', dirty: true };
        this.spreadsheetId.set(spreadsheetId);
        await this.saveLink();
      }
      await this.sync();
      return this.status() === 'saved' || this.status() === 'choose';
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  /** Signs in again after Google's hour runs out, then catches up. */
  async reconnect(): Promise<void> {
    if (!this.link) return;
    this.status.set('connecting');
    this.message.set('');
    const owner = this.ownerAccount;
    const clientId = this.google.settings().clientId;
    try {
      await this.signIn('');
      await this.sync();
      if (this.status() === 'saved' || this.status() === 'choose') this.rememberOwnerTab(owner, clientId);
    } catch (error) {
      this.fail(error);
    }
  }

  async unlink(): Promise<void> {
    this.clearOwnerTab();
    this.ownerAccount = '';
    clearTimeout(this.timer);
    this.link = null;
    this.synced = null;
    this.forgetToken();
    this.spreadsheetId.set('');
    this.title.set('');
    this.choice.set(null);
    this.status.set('off');
    this.message.set('');
    if (this.store.session() === 'legacy') await idbDelete(LINK_KEY).catch(() => undefined);
  }

  /** Writes now instead of waiting. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.writing = this.writing.then(() => this.write());
    return this.writing;
  }

  /** Reads the sheet again now, for when you edited it in Google Sheets. */
  async reloadFromSheet(): Promise<void> {
    if (!this.link) return;
    try {
      const remote = await this.read();
      if (!remote.data) {
        this.message.set('The sheet has no planner yet. Use "Save now" to write it.');
        return;
      }
      this.useRemote(remote, 'Loaded your planner from Google Sheets.');
      await this.saveLink();
    } catch (error) {
      this.fail(error);
    }
  }

  /** Both sides changed: keep this browser's planner and write it to the sheet. */
  async keepBrowser(): Promise<void> {
    this.choice.set(null);
    if (this.link) this.link.dirty = true;
    this.status.set('saving');
    await this.writeOrFail(true);
  }

  /** Both sides changed: load the sheet's planner into this browser (you can undo it). */
  async useSheet(): Promise<void> {
    const choice = this.choice();
    if (!choice || !this.link) return;
    this.choice.set(null);
    try {
      const remote = await this.read();
      if (!remote.data) throw new Error('The sheet no longer has a planner.');
      this.useRemote(remote, 'Loaded your planner from Google Sheets. Use Undo to bring back this browser’s version.');
      await this.saveLink();
    } catch (error) {
      this.fail(error);
    }
  }

  /* ---------------------------------------------------------------- syncing */

  /** Works out who has the newer planner and does the one safe thing. */
  private async sync(): Promise<void> {
    if (!this.link) return;
    this.status.set('connecting');
    const remote = await this.read();
    const local = this.store.data();
    const localRecords = local?.records.length ?? 0;
    if (!this.link.lastHash) {
      // First time this browser meets this sheet.
      if (!remote.data || remote.records === 0) return this.pushOrFail(remote);
      if (!local || localRecords === 0) {
        this.useRemote(remote, 'Loaded your planner from Google Sheets.');
        return this.saveLink();
      }
      return this.ask(remote, localRecords);
    }
    if (remote.hash === this.link.lastHash) {
      if (this.localChanges()) return this.pushOrFail(remote);
      this.status.set('saved');
      return;
    }
    // The sheet changed in Google Sheets since the last sync.
    if (!remote.data) {
      if (this.store.session() === 'owner') throw new Error('The planner layout is missing from Google Sheets. No data was written.');
      return this.pushOrFail(remote);
    }
    if (!this.localChanges()) {
      this.useRemote(remote, 'Loaded the changes made in Google Sheets.');
      return this.saveLink();
    }
    return this.ask(remote, localRecords);
  }

  private ask(remote: RemoteState, localRecords: number): void {
    this.choice.set({ remote: remote.data!, remoteRecords: remote.records, localRecords });
    this.status.set('choose');
    this.message.set('This browser and the Google Sheet both have changes. Choose which planner to keep.');
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.status.set('saving');
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async write(): Promise<void> {
    if (this.store.session() === 'guest' || this.store.session() === 'landing') return;
    if (!this.link || !this.store.data()) return;
    if (['choose', 'reconnect', 'connecting'].includes(this.status())) return;
    await this.writeOrFail(false);
  }

  private async writeOrFail(force: boolean): Promise<void> {
    if (!this.link) return;
    if (!this.hasToken()) {
      this.needsSignIn();
      return;
    }
    try {
      this.status.set('saving');
      const remote = await this.read();
      if (this.store.session() === 'owner' && !force && !this.localChanges() && remote.hash === this.link.lastHash) {
        this.status.set('saved');
        return;
      }
      if (this.store.session() === 'owner' && !remote.data) throw new Error('The planner layout is missing from Google Sheets. No data was written.');
      if (!force && this.link.lastHash && remote.hash !== this.link.lastHash && remote.data) {
        if (!this.localChanges()) {
          // Only the sheet changed: take its version.
          this.useRemote(remote, 'Loaded the changes made in Google Sheets.');
          await this.saveLink();
          return;
        }
        // Someone edited the sheet while this browser also changed: do not overwrite without asking.
        this.ask(remote, this.store.data()?.records.length ?? 0);
        return;
      }
      await this.push(remote);
    } catch (error) {
      this.fail(error);
    }
  }

  private async pushOrFail(remote: RemoteState): Promise<void> {
    try {
      this.status.set('saving');
      await this.push(remote);
    } catch (error) {
      this.fail(error);
    }
  }

  private async push(remote: RemoteState): Promise<void> {
    const data = this.store.data();
    if (!data || !this.link) return;
    const X = await this.lib();
    const base = workbookFromTabs(X, remote.values);
    const { workbook } = encodeWorkbook(X, data, base);
    const owned = plannerTabs(X, workbook);
    const tabs = tabsFromWorkbook(X, workbook, owned);
    const used = new Set(remote.tabs.map((t) => t.sheetId));
    const newSheetId = () => {
      let id = 0;
      do id = 100_000 + Math.floor(Math.random() * 2_000_000_000); while (used.has(id));
      used.add(id);
      return id;
    };
    const emptyTabs = remote.values
      .filter((t) => !t.grid.length && /^sheet\s?\d+$/i.test(t.title) && !owned.includes(t.title))
      .map((t) => t.title);
    const requests = pushRequests({ tabs, previouslyOwned: remote.owned, remote: remote.tabs, emptyTabs, newSheetId });
    await this.call(`${SHEETS_API}/${this.link.spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests, includeSpreadsheetInResponse: false }),
    });
    this.link.lastHash = tabsHash(tabs, owned);
    // An edit made while this write was on its way still needs saving.
    const changedMeanwhile = this.store.data() !== data;
    this.link.dirty = changedMeanwhile;
    this.synced = data;
    this.link.title = remote.title;
    this.title.set(remote.title);
    await this.saveLink();
    this.status.set('saved');
    this.message.set('');
    this.lastSaved.set(new Date());
    if (changedMeanwhile) this.schedule(SAVE_DELAY);
  }

  private useRemote(remote: RemoteState, message: string): void {
    if (!remote.data || !this.link) return;
    this.skipNext = true;
    if (this.store.data()) this.store.replace(remote.data, message);
    else this.store.open(remote.data);
    this.synced = this.store.data();
    this.link.lastHash = remote.hash;
    this.link.dirty = false;
    this.link.title = remote.title;
    this.title.set(remote.title);
    this.status.set('saved');
    this.lastSaved.set(new Date());
  }

  /** When you come back to the tab: load edits made in Google Sheets, if there are any. */
  private async pullIfChanged(): Promise<void> {
    if (!this.link || this.status() !== 'saved' || !this.hasToken()) return;
    try {
      const remote = await this.read();
      if (!this.link || remote.hash === this.link.lastHash || this.status() !== 'saved') return;
      if (!remote.data) return;
      if (this.localChanges()) this.ask(remote, this.store.data()?.records.length ?? 0);
      else {
        this.useRemote(remote, 'Loaded the changes made in Google Sheets.');
        await this.saveLink();
      }
    } catch (error) {
      if (error instanceof SheetsHttpError && error.status === 401) this.needsSignIn();
      else console.warn('Could not check the Google Sheet', error);
    }
  }

  /** Reads every tab of the sheet as plain values (no formatting). */
  private async read(): Promise<RemoteState> {
    if (!this.link) throw new Error('No Google Sheet is linked.');
    const id = this.link.spreadsheetId;
    const meta = await this.call<{ properties?: { title?: string }; sheets?: { properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number; columnCount?: number } } }[] }>(
      `${SHEETS_API}/${id}?fields=${encodeURIComponent('properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))')}`,
      { method: 'GET' },
    );
    const tabs: RemoteTab[] = (meta.sheets ?? []).map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title ?? ''),
      rows: Number(s.properties?.gridProperties?.rowCount ?? 0),
      columns: Number(s.properties?.gridProperties?.columnCount ?? 0),
    })).filter((t) => t.title);
    let values: Tab[] = [];
    if (tabs.length) {
      const ranges = tabs.map((t) => `ranges=${encodeURIComponent(wholeTab(t.title))}`).join('&');
      const answer = await this.call<{ valueRanges?: { values?: unknown[][] }[] }>(
        `${SHEETS_API}/${id}/values:batchGet?${ranges}&majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
        { method: 'GET' },
      );
      values = tabs.map((t, i) => ({ title: t.title, grid: answer.valueRanges?.[i]?.values as Tab['grid'] ?? [] }));
    }
    const X = await this.lib();
    const workbook = workbookFromTabs(X, values);
    values = tabsFromWorkbook(X, workbook);
    const owned = plannerTabs(X, workbook);
    let data: PlannerData | null = null;
    if (owned.length) {
      const decoded = decodeWorkbook(X, workbook, this.store.data()?.profile ?? DEFAULT_PROFILE);
      data = decoded.data;
      if (decoded.notes.length) this.message.set(decoded.notes.join(' '));
    }
    return { title: meta.properties?.title ?? '', tabs, values, owned, hash: owned.length ? tabsHash(values, owned) : '', data, records: data?.records.length ?? 0 };
  }

  private async call<T = unknown>(url: string, init: RequestInit): Promise<T> {
    if (!this.hasToken()) throw new SheetsHttpError(401, 'Google needs you to sign in again.');
    const response = await this.fetcher(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new SheetsHttpError(response.status, sheetsError(response.status, body.error?.message ?? ''));
    }
    return (await response.json().catch(() => ({}))) as T;
  }

  /* ---------------------------------------------------------------- helpers */

  /** True when this browser has edits the sheet does not have yet. */
  private localChanges(): boolean {
    return Boolean(this.link?.dirty) || (this.synced !== null && this.store.data() !== this.synced);
  }

  private markDirty(): void {
    if (!this.link || this.link.dirty) return;
    this.link.dirty = true;
    void this.saveLink();
  }

  private async saveLink(): Promise<void> {
    if (this.link && this.store.session() === 'legacy') await idbSet(LINK_KEY, { ...this.link }).catch(() => undefined);
  }

  private fail(error: unknown): void {
    if (error instanceof SheetsHttpError && error.status === 401) {
      this.needsSignIn();
      return;
    }
    const busy = error instanceof SheetsHttpError ? error.status === 429 || error.status >= 500 : error instanceof TypeError;
    if (this.link && busy) {
      this.message.set(error instanceof TypeError ? 'Could not reach Google Sheets. Your changes are safe in this browser and will be saved when you are online.' : (error as Error).message);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void (this.link?.lastHash ? this.flush() : this.sync().catch((e) => this.fail(e))), RETRY_DELAY);
      this.status.set('waiting');
      return;
    }
    console.error(error);
    this.status.set(this.link ? 'error' : 'off');
    this.message.set(error instanceof Error ? error.message : 'Something went wrong with Google Sheets.');
  }

  private needsSignIn(): void {
    if (this.store.session() === 'owner') this.clearOwnerTab();
    this.forgetToken();
    this.status.set('reconnect');
    this.message.set('Google sign-in expired. Keep this tab open and sign in again to save your pending changes.');
  }

  private hasToken(): boolean {
    return Boolean(this.token) && Date.now() < this.expires;
  }

  private async signIn(prompt: string): Promise<void> {
    const response = await this.authorize(prompt);
    if (!response.access_token) throw new Error('Google did not send access.');
    this.token = response.access_token;
    this.expires = Date.now() + (Number(response.expires_in) || 3600) * 1000 - 60_000;
    try {
      if (this.store.session() === 'legacy') sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: this.token, expires: this.expires }));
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

  private async signInWithGoogle(prompt: string): Promise<GoogleTokenResponse> {
    const clientId = this.google.settings().clientId;
    if (!clientId) throw new Error('Add your Google client ID first.');
    const gis = await loadGoogleIdentity();
    if (!this.client || this.clientFor !== clientId) {
      this.client = gis.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SHEETS_SCOPE,
        include_granted_scopes: true,
        callback: (response) => {
          const waiting = this.waiting;
          this.waiting = undefined;
          if (response.error) waiting?.reject(new Error(response.error_description || `Google sign-in stopped (${response.error}).`));
          else if (!gis.accounts.oauth2.hasGrantedAllScopes(response, SHEETS_SCOPE)) waiting?.reject(new Error('Google Sheets access was not allowed. Sign in again and tick the Google Sheets box.'));
          else waiting?.resolve(response);
        },
        error_callback: (error) => {
          const waiting = this.waiting;
          this.waiting = undefined;
          waiting?.reject(new Error(error.type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow pop-ups for this site and try again.' : 'The Google window was closed before you finished.'));
        },
      });
      this.clientFor = clientId;
    }
    const answer = new Promise<GoogleTokenResponse>((resolve, reject) => (this.waiting = { resolve, reject }));
    this.client.requestAccessToken({ prompt });
    return answer;
  }

  private lib(): Promise<XlsxLib> {
    return (this.libPromise ??= import('xlsx'));
  }
}
