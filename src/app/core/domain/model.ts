/* The whole planner in one shape. Pure TypeScript, no Angular, so it can be tested anywhere. */

export type CellValue = string | number | boolean;

export const FIELD_TYPES = ['text', 'number', 'money', 'date', 'time', 'checkbox', 'select', 'rating', 'url', 'richtext'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const TONES = ['sage', 'amber', 'rose', 'sand', 'teal', 'blue', 'plum'] as const;
export type Tone = (typeof TONES)[number];

/** One column of a collection. Values are stored by field id, so renaming a field keeps its data. */
export interface Field {
  id: string;
  name: string;
  type: FieldType;
  /** Choices for select fields. */
  options: string[];
}

/** A table you shape yourself. In Excel it is one sheet. */
export interface Collection {
  id: string;
  name: string;
  icon: string;
  tone: Tone;
  fields: Field[];
  /** Words that send a quick add line here, e.g. "spent" for Expenses. */
  quickWords: string[];
  order: number;
}

export interface PlannerRecord {
  id: string;
  collectionId: string;
  values: Record<string, CellValue>;
  created: string;
}

export interface Page {
  id: string;
  title: string;
  icon: string;
  /** Locked pages (Today, Calendar, Vision Board) cannot be deleted. */
  locked: boolean;
  hidden: boolean;
  order: number;
}

export const BLOCK_WIDTHS = [3, 4, 6, 8, 12] as const;
export type BlockWidth = (typeof BLOCK_WIDTHS)[number];

export const BLOCK_HEIGHTS = ['auto', 's', 'm', 'l'] as const;
export type BlockHeight = (typeof BLOCK_HEIGHTS)[number];

export const BLOCK_TYPES = [
  'today', 'checklist', 'table', 'chart', 'stat', 'counter', 'habits', 'board', 'calendar', 'gallery', 'note', 'notebook', 'assistant', 'diary', 'embed', 'insights', 'focus', 'focusStats', 'kaizen', 'savings', 'sleep',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export interface Block {
  id: string;
  pageId: string;
  type: BlockType;
  title: string;
  collectionId: string;
  w: BlockWidth;
  h: BlockHeight;
  order: number;
  settings: Record<string, CellValue>;
}

export interface Profile {
  name: string;
  currency: string;
  theme: 'light' | 'dark' | 'system';
}

export interface PlannerData {
  version: 2;
  profile: Profile;
  collections: Collection[];
  records: PlannerRecord[];
  pages: Page[];
  blocks: Block[];
}

let counter = 0;
/** Short, sortable, unique enough for one person's planner. */
export function createId(prefix = ''): string {
  counter = (counter + 1) % 1296;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`;
}

export function byOrder<T extends { order: number }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.order - b.order);
}

export function fieldOf(collection: Collection | undefined, fieldId: string): Field | undefined {
  return collection?.fields.find((f) => f.id === fieldId);
}

/** The first field of a type, used as a sensible default (e.g. the date field). */
export function firstField(collection: Collection | undefined, ...types: FieldType[]): Field | undefined {
  return collection?.fields.find((f) => types.includes(f.type));
}

/** The field that names a record: the first text field. */
export function titleField(collection: Collection | undefined): Field | undefined {
  return firstField(collection, 'text') ?? collection?.fields[0];
}

export function emptyValue(type: FieldType): CellValue {
  if (type === 'number' || type === 'money' || type === 'rating') return 0;
  if (type === 'checkbox') return false;
  return '';
}

export function blankValues(collection: Collection): Record<string, CellValue> {
  return Object.fromEntries(collection.fields.map((f) => [f.id, emptyValue(f.type)]));
}

export function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
