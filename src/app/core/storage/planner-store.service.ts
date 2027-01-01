import { Injectable, computed, signal } from '@angular/core';
import { BLOCK_DEFS } from '../domain/blocks';
import { readValue } from '../domain/fields';
import { newRecordError } from '../domain/record-validation';
import {
  Block, BlockType, CellValue, Collection, Field, FieldType, Page, PlannerData, PlannerRecord, Profile, TONES,
  blankValues, byOrder, createId,
} from '../domain/model';
import { addTemplate, starterPlanner, upgradePlanner } from '../domain/templates';
import { todayIso } from '../domain/dates';
import { withSavingsSnapshot } from '../domain/savings';
import { idbGet, idbSet } from './idb';

export const DEFAULT_PROFILE: Profile = { name: '', currency: 'INR', theme: 'system' };
const STORAGE_KEY = 'planner';
const HISTORY_LIMIT = 30;

export interface Toast { id: number; message: string; undo: boolean; }

/**
 * The single source of truth. Every change goes through commit(), which
 * keeps an undo history and saves to the browser (IndexedDB) a moment later.
 * ExcelSyncService listens to the same data and writes the Excel file.
 */
@Injectable({ providedIn: 'root' })
export class PlannerStore {
  readonly data = signal<PlannerData | null>(null);
  readonly loaded = signal(false);
  readonly session = signal<'legacy' | 'landing' | 'guest' | 'owner'>('legacy');
  readonly toast = signal<Toast | null>(null);

  readonly profile = computed(() => this.data()?.profile ?? DEFAULT_PROFILE);
  readonly currency = computed(() => this.profile().currency);
  readonly collections = computed(() => byOrder(this.data()?.collections ?? []));
  readonly pages = computed(() => byOrder(this.data()?.pages ?? []));
  readonly visiblePages = computed(() => this.pages().filter((p) => !p.hidden));

  private readonly collectionMap = computed(() => new Map(this.collections().map((c) => [c.id, c])));
  private readonly recordMap = computed(() => {
    const map = new Map<string, PlannerRecord[]>();
    for (const r of this.data()?.records ?? []) {
      const list = map.get(r.collectionId);
      if (list) list.push(r);
      else map.set(r.collectionId, [r]);
    }
    return map;
  });
  private readonly blockMap = computed(() => {
    const map = new Map<string, Block[]>();
    for (const b of byOrder(this.data()?.blocks ?? [])) {
      const list = map.get(b.pageId);
      if (list) list.push(b);
      else map.set(b.pageId, [b]);
    }
    return map;
  });

  private history: PlannerData[] = [];
  private saveTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private toastId = 0;

  /** A session never loads or writes the old browser planner. */
  beginSession(mode: 'landing' | 'owner' | 'guest'): void {
    clearTimeout(this.saveTimer);
    clearTimeout(this.toastTimer);
    this.history = [];
    this.toast.set(null);
    this.data.set(null);
    this.session.set(mode);
    this.loaded.set(true);
    if (mode === 'guest') this.start({ ...DEFAULT_PROFILE, name: 'Guest' }, true);
  }

  collection(id: string): Collection | undefined {
    return this.collectionMap().get(id);
  }
  records(collectionId: string): PlannerRecord[] {
    return this.recordMap().get(collectionId) ?? [];
  }
  blocks(pageId: string): Block[] {
    return this.blockMap().get(pageId) ?? [];
  }
  page(id: string): Page | undefined {
    return this.pages().find((p) => p.id === id);
  }

  /** Loads the planner saved in this browser, if any. */
  async load(): Promise<void> {
    try {
      const saved = await idbGet<PlannerData>(STORAGE_KEY);
      if (saved && saved.version === 2) this.data.set(withSavingsSnapshot(upgradePlanner(saved), todayIso()));
    } catch (error) {
      console.error('Could not read the saved planner', error);
    } finally {
      this.loaded.set(true);
    }
  }

  start(profile: Profile, sample: boolean): void {
    this.history = [];
    this.data.set(starterPlanner(profile, sample, todayIso()));
    this.scheduleSave();
  }

  /** Uses a planner read from a file or Google Sheets when this browser has none yet. */
  open(next: PlannerData): void {
    this.history = [];
    this.data.set(withSavingsSnapshot(upgradePlanner(next), todayIso()));
    this.scheduleSave();
  }

  /** Swaps in a whole planner, e.g. one read from Excel. Can be undone. */
  replace(next: PlannerData, message?: string): void {
    this.commit(() => next, message, true);
  }

  /** Clears the planner in this browser (the Excel file is not touched). */
  reset(): void {
    this.history = [];
    this.data.set(null);
    void idbSet(STORAGE_KEY, null);
  }

  undo(): void {
    const previous = this.history.pop();
    if (!previous) return;
    this.data.set(previous);
    this.scheduleSave();
    this.say('Undone.', false);
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  /* ---------------- Records ---------------- */

  addRecord(collectionId: string, values: Record<string, CellValue> = {}): string {
    const collection = this.collection(collectionId);
    if (!collection || newRecordError(collection, values)) return '';
    const record: PlannerRecord = {
      id: createId('r'), collectionId, created: new Date().toISOString().slice(0, 19), values: { ...blankValues(collection), ...values },
    };
    this.commit((d) => ({ ...d, records: [...d.records, record] }));
    return record.id;
  }

  updateRecord(id: string, values: Record<string, CellValue>): void {
    this.commit((d) => ({ ...d, records: d.records.map((r) => (r.id === id ? { ...r, values: { ...r.values, ...values } } : r)) }));
  }

  /** Quiet removes (like un-ticking a habit) skip the "Deleted" message. */
  removeRecord(id: string, quiet = false): void {
    this.commit((d) => ({ ...d, records: d.records.filter((r) => r.id !== id) }), quiet ? undefined : 'Deleted 1 item.', !quiet);
  }

  /** Removes many rows in one step, so one Undo brings them all back. */
  removeRecords(ids: readonly string[], message: string): void {
    if (!ids.length) return;
    const gone = new Set(ids);
    this.commit((d) => ({ ...d, records: d.records.filter((r) => !gone.has(r.id)) }), message, true);
  }

  /** Adds a record when none exists for the date, otherwise updates it. Used by daily counters. */
  upsertForDate(collectionId: string, dateFieldId: string, date: string, values: Record<string, CellValue>): void {
    const existing = this.records(collectionId).find((r) => r.values[dateFieldId] === date);
    if (existing) this.updateRecord(existing.id, values);
    else this.addRecord(collectionId, { [dateFieldId]: date, ...values });
  }

  /* ---------------- Pages ---------------- */

  addPage(title: string, icon = 'list'): string {
    const page: Page = { id: createId('p'), title: title.trim() || 'New page', icon: icon || 'list', locked: false, hidden: false, order: this.pages().length };
    this.commit((d) => ({ ...d, pages: [...d.pages, page] }));
    return page.id;
  }

  updatePage(id: string, patch: Partial<Omit<Page, 'id' | 'locked'>>): void {
    this.commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }

  movePage(id: string, step: -1 | 1): void {
    const from = this.pages().findIndex((p) => p.id === id);
    this.movePageTo(id, from + step);
  }

  movePageTo(id: string, to: number): void {
    const next = [...this.pages()];
    const from = next.findIndex((p) => p.id === id);
    if (from < 0 || !Number.isInteger(to) || to < 0 || to >= next.length || from === to) return;
    const [page] = next.splice(from, 1);
    next.splice(to, 0, page);
    const order = new Map(next.map((p, i) => [p.id, i]));
    this.commit((d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, order: order.get(p.id) ?? p.order })) }));
  }

  removePage(id: string): void {
    const page = this.page(id);
    if (!page || page.locked) return;
    this.commit((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== id), blocks: d.blocks.filter((b) => b.pageId !== id) }), `Deleted the page "${page.title}". Its lists are kept.`, true);
  }

  /* ---------------- Blocks ---------------- */

  addBlock(pageId: string, type: BlockType, collectionId = ''): string {
    const def = BLOCK_DEFS[type];
    const collection = this.collection(collectionId);
    const block: Block = {
      id: createId('b'), pageId, type, title: type === 'insights' ? '' : collection && def.needsCollection ? collection.name : def.label,
      collectionId: def.needsCollection ? collectionId : '', w: def.defaultWidth, h: 'auto', order: -1, settings: def.defaults(collection),
    };
    this.commit((d) => ({ ...d, blocks: renumber([...d.blocks, block], pageId) }));
    return block.id;
  }

  updateBlock(id: string, patch: Partial<Omit<Block, 'id' | 'pageId'>>): void {
    this.commit((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  }

  updateBlockSettings(id: string, patch: Record<string, CellValue>): void {
    this.commit((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, settings: { ...b.settings, ...patch } } : b)) }));
  }

  /** Changing a block's list resets its field settings to fit the new list. */
  changeBlockCollection(id: string, collectionId: string): void {
    const collection = this.collection(collectionId);
    this.commit((d) => ({
      ...d,
      blocks: d.blocks.map((b) => (b.id === id ? { ...b, collectionId, settings: { ...BLOCK_DEFS[b.type].defaults(collection), ...pickNonField(b.settings) } } : b)),
    }));
  }

  duplicateBlock(id: string): void {
    const block = this.data()?.blocks.find((b) => b.id === id);
    if (!block) return;
    const copy: Block = { ...block, id: createId('b'), title: `${block.title} copy`, order: block.order + 0.5, settings: { ...block.settings } };
    this.commit((d) => ({ ...d, blocks: renumber([...d.blocks, copy], block.pageId) }));
  }

  removeBlock(id: string): void {
    const block = this.data()?.blocks.find((b) => b.id === id);
    if (!block) return;
    this.commit((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }), `Removed "${block.title || BLOCK_DEFS[block.type].label}".`, true);
  }

  /** Saves a new block order for a page after drag and drop. */
  reorderBlocks(pageId: string, orderedIds: string[]): void {
    const order = new Map(orderedIds.map((id, i) => [id, i]));
    this.commit((d) => ({ ...d, blocks: d.blocks.map((b) => (b.pageId === pageId && order.has(b.id) ? { ...b, order: order.get(b.id)! } : b)) }));
  }

  /* ---------------- Collections and fields ---------------- */

  addCollection(name: string): string {
    const collection: Collection = {
      id: createId('c'), name: name.trim() || 'New list', icon: 'list', tone: TONES[this.collections().length % TONES.length], quickWords: [],
      order: this.collections().length,
      fields: [
        { id: createId('f'), name: 'Name', type: 'text', options: [] },
        { id: createId('f'), name: 'Date', type: 'date', options: [] },
        { id: createId('f'), name: 'Done', type: 'checkbox', options: [] },
      ],
    };
    this.commit((d) => ({ ...d, collections: [...d.collections, collection] }));
    return collection.id;
  }

  updateCollection(id: string, patch: Partial<Omit<Collection, 'id' | 'fields'>>): void {
    this.commit((d) => ({ ...d, collections: d.collections.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  }

  removeCollection(id: string): void {
    const collection = this.collection(id);
    if (!collection) return;
    this.commit((d) => ({
      ...d,
      collections: d.collections.filter((c) => c.id !== id),
      records: d.records.filter((r) => r.collectionId !== id),
      blocks: d.blocks.map((b) => (b.collectionId === id ? { ...b, collectionId: '' } : b)),
    }), `Deleted the list "${collection.name}".`, true);
  }

  addField(collectionId: string, name: string, type: FieldType): void {
    const field: Field = { id: createId('f'), name: name.trim() || 'New field', type, options: type === 'select' ? ['Option 1'] : [] };
    this.commit((d) => ({
      ...d,
      collections: d.collections.map((c) => (c.id === collectionId ? { ...c, fields: [...c.fields, field] } : c)),
      records: d.records.map((r) => (r.collectionId === collectionId ? { ...r, values: { ...r.values, [field.id]: readValue(null, type) } } : r)),
    }));
  }

  /** Changing a field's type converts the values that are already there. */
  updateField(collectionId: string, fieldId: string, patch: Partial<Omit<Field, 'id'>>): void {
    const old = this.collection(collectionId)?.fields.find((f) => f.id === fieldId);
    if (!old) return;
    const next: Field = { ...old, ...patch };
    const convert = patch.type !== undefined && patch.type !== old.type;
    this.commit((d) => ({
      ...d,
      collections: d.collections.map((c) => (c.id === collectionId ? { ...c, fields: c.fields.map((f) => (f.id === fieldId ? next : f)) } : c)),
      records: convert
        ? d.records.map((r) => (r.collectionId === collectionId ? { ...r, values: { ...r.values, [fieldId]: readValue(r.values[fieldId], next.type, next.options) } } : r))
        : d.records,
    }));
  }

  moveField(collectionId: string, fieldId: string, step: -1 | 1): void {
    const fields = this.collection(collectionId)?.fields ?? [];
    this.moveFieldTo(collectionId, fieldId, fields.findIndex((f) => f.id === fieldId) + step);
  }

  moveFieldTo(collectionId: string, fieldId: string, to: number): void {
    const fields = [...(this.collection(collectionId)?.fields ?? [])];
    const from = fields.findIndex((f) => f.id === fieldId);
    if (from < 0 || !Number.isInteger(to) || to < 0 || to >= fields.length || from === to) return;
    const [field] = fields.splice(from, 1);
    fields.splice(to, 0, field);
    this.commit((d) => ({
      ...d,
      collections: d.collections.map((c) => c.id === collectionId ? { ...c, fields } : c),
    }));
  }

  removeField(collectionId: string, fieldId: string): void {
    const field = this.collection(collectionId)?.fields.find((f) => f.id === fieldId);
    if (!field) return;
    this.commit((d) => ({
      ...d,
      collections: d.collections.map((c) => (c.id === collectionId ? { ...c, fields: c.fields.filter((f) => f.id !== fieldId) } : c)),
    }), `Removed the field "${field.name}".`, true);
  }

  addTemplate(templateId: string, sample: boolean): void {
    this.commit((d) => addTemplate(d, templateId, sample, todayIso()), 'Template added.', true);
  }

  setProfile(patch: Partial<Profile>): void {
    this.commit((d) => ({ ...d, profile: { ...d.profile, ...patch } }));
  }

  /* ---------------- Internals ---------------- */

  private commit(change: (data: PlannerData) => PlannerData, message?: string, undoable = false): void {
    const current = this.data();
    if (!current) return;
    this.history.push(current);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    // This month's savings total is kept in the same step, so Undo removes both together.
    this.data.set(withSavingsSnapshot(change(current), todayIso()));
    this.scheduleSave();
    if (message) this.say(message, undoable);
  }

  private say(message: string, undo: boolean): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ id: ++this.toastId, message, undo });
    this.toastTimer = setTimeout(() => this.toast.set(null), 6000);
  }

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    if (this.session() !== 'legacy') return;
    this.saveTimer = setTimeout(() => {
      void idbSet(STORAGE_KEY, this.data()).catch((error: unknown) => console.error('Could not save in this browser', error));
    }, 300);
  }
}

function renumber(blocks: Block[], pageId: string): Block[] {
  const order = new Map(byOrder(blocks.filter((b) => b.pageId === pageId)).map((b, i) => [b.id, i]));
  return blocks.map((b) => (order.has(b.id) ? { ...b, order: order.get(b.id)! } : b));
}

/** Settings that do not point at a field survive a change of list (chart type, colours, page size). */
function pickNonField(settings: Record<string, CellValue>): Record<string, CellValue> {
  return Object.fromEntries(Object.entries(settings).filter(([key]) => !/field|columns|groupBy|splitBy/i.test(key)));
}
