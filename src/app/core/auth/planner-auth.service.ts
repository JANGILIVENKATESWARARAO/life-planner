import { Injectable, inject, signal } from '@angular/core';
import { GoogleSheetsSyncService } from '../google/google-sheets-sync.service';
import { PlannerStore } from '../storage/planner-store.service';
import { isPlannerUser } from './planner-user';

@Injectable({ providedIn: 'root' })
export class PlannerAuthService {
  private readonly store = inject(PlannerStore);
  private readonly sheets = inject(GoogleSheetsSyncService);
  readonly busy = signal(false);
  readonly error = signal('');
  async login(username: string, password: string): Promise<void> {
    if (this.busy() || this.store.session() !== 'landing') return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (!isPlannerUser(username, password)) this.error.set('Username or password is incorrect.');
      else this.store.beginSession('owner');
    } finally { this.busy.set(false); }
  }
  async logout(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.sheets.leaveSession();
    } catch { this.error.set('Sign-out failed. Try again.'); }
    finally { this.busy.set(false); }
  }
}
