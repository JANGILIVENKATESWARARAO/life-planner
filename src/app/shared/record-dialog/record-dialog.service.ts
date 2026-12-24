import { Injectable, signal } from '@angular/core';
import { CellValue } from '../../core/domain/model';

export interface RecordDialogState {
  collectionId: string;
  /** Empty for a new record. */
  recordId: string;
  preset: Record<string, CellValue>;
}

/** Opens the record editor from anywhere: a table row, a card, a calendar day. */
@Injectable({ providedIn: 'root' })
export class RecordDialogService {
  readonly state = signal<RecordDialogState | null>(null);

  edit(collectionId: string, recordId: string): void {
    this.state.set({ collectionId, recordId, preset: {} });
  }
  create(collectionId: string, preset: Record<string, CellValue> = {}): void {
    this.state.set({ collectionId, recordId: '', preset });
  }
  close(): void {
    this.state.set(null);
  }
}
