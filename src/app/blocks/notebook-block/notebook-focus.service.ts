import { Injectable, signal } from '@angular/core';

/** Asks the Notebook to open one note, e.g. after the Assistant created it. */
@Injectable({ providedIn: 'root' })
export class NotebookFocusService {
  readonly noteId = signal('');

  open(noteId: string): void {
    this.noteId.set(noteId);
  }
  clear(): void {
    this.noteId.set('');
  }
}
