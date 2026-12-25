import { Injectable, inject, signal } from '@angular/core';
import { GoogleSheetsSyncService } from '../google/google-sheets-sync.service';
import { PlannerStore } from '../storage/planner-store.service';

@Injectable({ providedIn: 'root' })
export class PlannerAuthService {
  private readonly store = inject(PlannerStore);
  private readonly sheets = inject(GoogleSheetsSyncService);
  readonly busy = signal(false);
  readonly error = signal('');
  private async request(body: object): Promise<Response> {
    return fetch('/.netlify/functions/planner-auth', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  }
  async login(username: string, password: string): Promise<void> {
    if (this.busy() || this.store.session() !== 'landing') return;
    this.busy.set(true);
    this.error.set('');
    try {
      const response = await this.request({ action: 'login', username, password });
      if (response.status === 401) this.error.set('Username or password is incorrect.');
      else if (response.status !== 204) this.error.set('App sign-in is not available. Check the Netlify setup.');
      else this.store.beginSession('owner');
    } catch { this.error.set('Could not reach app sign-in. Try again.'); }
    finally { this.busy.set(false); }
  }
  async logout(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.sheets.leaveSession(async () => {
        const response = await this.request({ action: 'logout' });
        if (response.status !== 204) throw new Error('Sign-out failed. Try again.');
      });
    } catch { this.error.set('Sign-out failed. Try again.'); }
    finally { this.busy.set(false); }
  }
}
