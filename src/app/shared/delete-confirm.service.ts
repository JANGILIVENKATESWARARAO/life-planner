import { Injectable, signal } from '@angular/core';

export interface DeleteRequest { title: string; detail: string; action: () => void; confirmLabel: string; }

/** One confirmation for explicit deletion actions across the planner. */
@Injectable({ providedIn: 'root' })
export class DeleteConfirmService {
  readonly pending = signal<DeleteRequest | null>(null);

  ask(title: string, detail: string, action: () => void, confirmLabel = 'Delete'): void {
    if (!this.pending()) this.pending.set({ title, detail, action, confirmLabel });
  }

  cancel(): void { this.pending.set(null); }

  confirm(): void {
    const request = this.pending();
    if (!request) return;
    this.pending.set(null);
    request.action();
  }
}
