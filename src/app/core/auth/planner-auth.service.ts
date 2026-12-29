import { Injectable, inject, signal } from '@angular/core';
import { GoogleSheetsSyncService } from '../google/google-sheets-sync.service';
import { PlannerStore } from '../storage/planner-store.service';
import { AUTH_URL, Fetcher, apiProblem, callApi } from './planner-api';
import { PlannerConfigService } from './planner-config.service';

/**
 * Owner sign-in. The username and password are checked on the server (Netlify Functions),
 * which keeps only a secure hash of the password and sets a private session cookie.
 */
@Injectable({ providedIn: 'root' })
export class PlannerAuthService {
  private readonly store = inject(PlannerStore);
  private readonly sheets = inject(GoogleSheetsSyncService);
  private readonly config = inject(PlannerConfigService);
  readonly busy = signal(false);
  readonly error = signal('');
  /** A friendly note, such as "a code is on its way". */
  readonly notice = signal('');
  /** True while the app checks for an earlier sign-in at start-up. */
  readonly checking = signal(false);
  readonly username = signal('');

  /** Swappable in tests. */
  fetcher: Fetcher = (url, init) => fetch(url, init);

  /** At start-up: if you signed in before (and the session is still valid), open your planner again. */
  async resume(): Promise<void> {
    if (this.store.session() !== 'landing') return;
    this.checking.set(true);
    try {
      const answer = await callApi<{ username: string }>(this.fetcher, AUTH_URL);
      if (answer.ok && this.store.session() === 'landing') {
        try {
          await this.opened(answer.body.username);
          if (this.store.session() === 'owner' && this.config.state() === 'ready') await this.sheets.restoreOwner();
        } catch {
          // If saved settings cannot be loaded, leave reconnect to the user.
        }
      } else if (answer.status === 401 || answer.status === 403) {
        this.sheets.clearOwnerTab();
      }
    } finally {
      this.checking.set(false);
    }
  }

  async login(username: string, password: string): Promise<void> {
    if (this.busy() || this.store.session() !== 'landing') return;
    await this.run(async () => {
      const answer = await callApi<{ username: string }>(this.fetcher, AUTH_URL, { method: 'POST', body: JSON.stringify({ action: 'login', username, password }) });
      if (answer.ok) void this.opened(answer.body.username);
      else this.error.set(apiProblem(answer, 'Username or password is incorrect.'));
    });
  }

  /** Sends a 6-digit code to the account email. Returns true when the next step can be shown. */
  async forgot(): Promise<boolean> {
    if (this.busy()) return false;
    let sent = false;
    await this.run(async () => {
      const answer = await callApi(this.fetcher, AUTH_URL, { method: 'POST', body: JSON.stringify({ action: 'forgot' }) });
      sent = answer.ok;
      if (answer.ok) this.notice.set(answer.body.message || 'A code was sent to your registered email.');
      else this.error.set(apiProblem(answer, 'Could not send the code. Try again.'));
    });
    return sent;
  }

  /** Checks the code, saves the new password and signs you in. */
  async reset(code: string, password: string): Promise<void> {
    if (this.busy() || this.store.session() !== 'landing') return;
    await this.run(async () => {
      const answer = await callApi<{ username: string }>(this.fetcher, AUTH_URL, { method: 'POST', body: JSON.stringify({ action: 'reset', code, password }) });
      if (answer.ok) void this.opened(answer.body.username);
      else this.error.set(apiProblem(answer, 'Could not reset the password. Try again.'));
    });
  }

  async logout(): Promise<void> {
    if (this.busy()) return;
    await this.run(async () => {
      try {
        await this.sheets.leaveSession(async () => {
          await callApi(this.fetcher, AUTH_URL, { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
        });
      } catch {
        this.error.set('Sign-out failed. Try again.');
        return;
      }
      if (this.store.session() === 'landing') {
        this.config.reset();
        this.username.set('');
      }
    });
  }

  clearMessages(): void {
    this.error.set('');
    this.notice.set('');
  }

  private opened(username: string): Promise<void> {
    this.username.set(username || '');
    this.sheets.setOwnerAccount(username || '');
    this.store.beginSession('owner');
    return this.config.load();
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.clearMessages();
    try {
      await work();
    } finally {
      this.busy.set(false);
    }
  }
}
