import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { WorkBook } from 'xlsx';
import { PlannerData } from '../domain/model';
import { decodeWorkbook, encodeWorkbook, XlsxLib } from './excel-codec';
import {
  ExcelFileHandle, canLinkFiles, download, hasPermission, isCancel, isLocked, pickExistingFile, pickNewFile, writeFile,
} from './file-access';
import { idbDelete, idbGet, idbSet } from './idb';
import { DEFAULT_PROFILE, PlannerStore } from './planner-store.service';

export type SyncStatus = 'off' | 'saving' | 'saved' | 'waiting' | 'reconnect' | 'error';
const HANDLE_KEY = 'excel-handle';
const SYNCED_KEY = 'excel-synced-at';
const SAVE_DELAY = 1200;
const RETRY_DELAY = 15000;

/**
 * Keeps the linked Excel file in step with the planner.
 * The browser copy is saved first, so a locked or missing file never loses work.
 * When the file changes in Excel, those changes are read back the next time you return to the app.
 */
const isPlannerWorkbook = (workbook: WorkBook) => Boolean(workbook.Sheets['_Collections']);

/** Puts the lists, pages and blocks of an imported planner after the current ones. */
export function mergePlanner(current: PlannerData, extra: PlannerData): PlannerData {
  return {
    ...current,
    collections: [...current.collections, ...extra.collections.map((c, i) => ({ ...c, order: current.collections.length + i }))],
    records: [...current.records, ...extra.records],
    pages: [...current.pages, ...extra.pages.map((p, i) => ({ ...p, order: current.pages.length + i }))],
    blocks: [...current.blocks, ...extra.blocks],
  };
}

@Injectable({ providedIn: 'root' })
export class ExcelSyncService {
  private readonly store = inject(PlannerStore);

  readonly canLink = canLinkFiles();
  readonly status = signal<SyncStatus>('off');
  readonly fileName = signal('');
  readonly message = signal('');
  readonly lastSaved = signal<Date | null>(null);

  private handle: ExcelFileHandle | null = null;
  private base: WorkBook | undefined;
  private timer?: ReturnType<typeof setTimeout>;
  private libPromise?: Promise<XlsxLib>;
  private skipNext = false;
  private writing: Promise<void> = Promise.resolve();

  constructor() {
    // Any change to the planner schedules a write while a file is linked.
    effect(() => {
      const data = this.store.data();
      untracked(() => {
        if (!data || !this.handle) return;
        if (this.skipNext) {
          this.skipNext = false;
          return;
        }
        if (this.status() === 'reconnect') return;
        this.schedule(SAVE_DELAY);
      });
    });
    const onReturn = () => {
      if (document.visibilityState === 'visible') void this.pullIfChanged();
    };
    document.addEventListener('visibilitychange', onReturn);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onReturn));
  }

  /** Called at start-up: finds the remembered file. A permission click may still be needed. */
  async restore(): Promise<void> {
    if (!this.canLink) return;
    const handle = await idbGet<ExcelFileHandle>(HANDLE_KEY).catch(() => undefined);
    if (!handle) return;
    this.handle = handle;
    this.fileName.set(handle.name);
    if (await hasPermission(handle, false)) {
      this.status.set('saved');
      await this.pullIfChanged();
    } else {
      this.status.set('reconnect');
      this.message.set('Click Reconnect so the app can keep saving to your Excel file.');
    }
  }

  /** Creates a new workbook on disk and keeps saving to it. */
  async linkNewFile(): Promise<boolean> {
    try {
      const handle = await pickNewFile();
      await this.adopt(handle);
      await this.flush();
      return true;
    } catch (error) {
      return this.fail(error);
    }
  }

  /** Opens a workbook, loads it into the planner, and keeps saving to it. */
  async openFile(): Promise<boolean> {
    try {
      const handle = await pickExistingFile();
      const data = await this.readHandle(handle);
      await this.adopt(handle);
      this.skipNext = true;
      if (this.store.data()) this.store.replace(data, `Opened ${handle.name}.`);
      else this.store.data.set(data);
      await idbSet(SYNCED_KEY, Date.now());
      return true;
    } catch (error) {
      return this.fail(error);
    }
  }

  async reconnect(): Promise<void> {
    if (!this.handle) return;
    try {
      if (!(await hasPermission(this.handle, true))) return;
      this.status.set('saved');
      this.message.set('');
      const pulled = await this.pullIfChanged();
      if (!pulled) await this.flush();
    } catch (error) {
      this.fail(error);
    }
  }

  async unlink(): Promise<void> {
    clearTimeout(this.timer);
    this.handle = null;
    this.base = undefined;
    this.fileName.set('');
    this.status.set('off');
    this.message.set('');
    await idbDelete(HANDLE_KEY);
  }

  /** Reads Excel again now, for when you edited the file and want it in the app. */
  async reloadFromFile(): Promise<void> {
    if (!this.handle) return;
    try {
      const data = await this.readHandle(this.handle);
      this.skipNext = true;
      this.store.replace(data, `Loaded ${this.handle.name} again.`);
      await idbSet(SYNCED_KEY, Date.now());
      this.status.set('saved');
    } catch (error) {
      this.fail(error);
    }
  }

  /** Writes a copy you can keep, email or open anywhere. Works in every browser. */
  async downloadCopy(): Promise<void> {
    const data = this.store.data();
    if (!data) return;
    const X = await this.lib();
    download(encodeWorkbook(X, data, this.base).bytes, this.fileName() || 'life-planner-2027.xlsx');
  }

  /** Imports a workbook picked with a normal file input (all browsers). */
  async importFile(file: File): Promise<string[]> {
    const X = await this.lib();
    const workbook = X.read(await file.arrayBuffer(), { type: 'array' });
    const { data, notes } = decodeWorkbook(X, workbook, this.store.profile());
    const current = this.store.data();
    if (!current) this.store.data.set(data);
    else if (isPlannerWorkbook(workbook)) this.store.replace(data, `Imported ${file.name}.`);
    // A plain workbook adds its sheets as new lists next to what you already have.
    else this.store.replace(mergePlanner(current, data), `Added ${data.collections.length} lists from ${file.name}.`);
    return notes;
  }

  /** Writes now instead of waiting. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.writing = this.writing.then(() => this.write());
    return this.writing;
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.status.set('saving');
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async write(): Promise<void> {
    const data = this.store.data();
    if (!data || !this.handle) return;
    try {
      this.status.set('saving');
      const X = await this.lib();
      const { workbook, bytes } = encodeWorkbook(X, data, this.base);
      await writeFile(this.handle, bytes);
      this.base = workbook;
      this.status.set('saved');
      this.message.set('');
      this.lastSaved.set(new Date());
      await idbSet(SYNCED_KEY, Date.now());
    } catch (error) {
      if (isLocked(error)) {
        this.status.set('waiting');
        this.message.set('The file is open in Excel. Your changes are safe in the app and will be saved when the file is free.');
        this.schedule(RETRY_DELAY);
        this.status.set('waiting');
        return;
      }
      this.fail(error);
    }
  }

  /** If the file was changed outside the app since our last save, load it. */
  private async pullIfChanged(): Promise<boolean> {
    if (!this.handle || this.status() === 'reconnect' || this.status() === 'saving') return false;
    try {
      const file = await this.handle.getFile();
      const syncedAt = (await idbGet<number>(SYNCED_KEY)) ?? 0;
      if (file.lastModified <= syncedAt + 2000) return false;
      const data = await this.readHandle(this.handle);
      this.skipNext = true;
      this.store.replace(data, 'Loaded the changes you made in Excel.');
      await idbSet(SYNCED_KEY, Date.now());
      return true;
    } catch (error) {
      if (!isLocked(error)) console.warn('Could not check the Excel file', error);
      return false;
    }
  }

  private async readHandle(handle: ExcelFileHandle): Promise<PlannerData> {
    const X = await this.lib();
    const workbook = X.read(await (await handle.getFile()).arrayBuffer(), { type: 'array' });
    this.base = workbook;
    const { data, notes } = decodeWorkbook(X, workbook, this.store.data()?.profile ?? DEFAULT_PROFILE);
    if (notes.length) this.message.set(notes.join(' '));
    return data;
  }

  private async adopt(handle: ExcelFileHandle): Promise<void> {
    this.handle = handle;
    this.fileName.set(handle.name);
    this.status.set('saved');
    await idbSet(HANDLE_KEY, handle);
  }

  private fail(error: unknown): boolean {
    if (isCancel(error)) return false;
    console.error(error);
    this.status.set(this.handle ? 'error' : 'off');
    this.message.set(error instanceof Error ? error.message : 'Something went wrong with the Excel file.');
    return false;
  }

  private lib(): Promise<XlsxLib> {
    return (this.libPromise ??= import('xlsx'));
  }
}
