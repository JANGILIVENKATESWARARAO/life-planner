import { upgradePlanner } from '../domain/templates';
import type { WorkBook, WorkSheet } from 'xlsx';
import { BLOCK_HEIGHTS, BLOCK_TYPES, BLOCK_WIDTHS, Block, CellValue, Collection, FIELD_TYPES, Field, FieldType, Page, PlannerData, PlannerRecord, Profile, TONES, createId, pick } from '../domain/model';
import { normalizeName, readValue } from '../domain/fields';

/* ----------------------------------------------------------------------------
 * Planner <-> Excel workbook.
 * - One sheet per collection, with your field names as headers (plus ID and Created).
 * - Sheets starting with "_" hold the layout: collections, fields, pages, blocks, profile.
 * - A column you add in Excel becomes a new text field. Sheets the app does not own are kept.
 * - A workbook without "_Collections" is imported as plain tables, one collection per sheet.
 * ------------------------------------------------------------------------- */

export type XlsxLib = typeof import('xlsx');

const META = { collections: '_Collections', fields: '_Fields', pages: '_Pages', blocks: '_Blocks', profile: '_Profile' } as const;
type Grid = unknown[][];

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], unique, not starting with "_". */
export function sheetNameFor(name: string, taken: Set<string>): string {
  const base = (name.replace(/[:\\/?*[\]]/g, ' ').replace(/^_+/, '').trim() || 'List').slice(0, 28);
  let candidate = base;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${base.slice(0, 26)} ${i}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

function toGrid(X: XlsxLib, sheet: WorkSheet | undefined): Grid {
  return sheet ? X.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, blankrows: false }) : [];
}

/** Header row to objects keyed by normalized header. */
function objects(grid: Grid): Record<string, unknown>[] {
  const [head = [], ...body] = grid;
  const keys = head.map((h) => normalizeName(String(h ?? '')));
  return body.filter((r) => r.some((c) => c !== null && c !== '')).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) && text(v) !== '' ? Number(v) : fallback);
const bool = (v: unknown) => v === true || /^(true|yes|1|x)$/i.test(text(v));

export interface DecodeResult { data: PlannerData; notes: string[]; }

export function decodeWorkbook(X: XlsxLib, workbook: WorkBook, fallbackProfile: Profile): DecodeResult {
  if (!workbook.Sheets[META.collections]) return importPlainWorkbook(X, workbook, fallbackProfile);
  const notes: string[] = [];
  const profileRows = objects(toGrid(X, workbook.Sheets[META.profile]));
  const profileValue = (key: string) => text(profileRows.find((r) => normalizeName(text(r['setting'])) === key)?.['value']);
  const profile: Profile = {
    name: profileValue('name') || fallbackProfile.name,
    currency: profileValue('currency') || fallbackProfile.currency,
    theme: pick(profileValue('theme'), ['light', 'dark', 'system'] as const, fallbackProfile.theme),
  };

  const fieldRows = objects(toGrid(X, workbook.Sheets[META.fields]));
  const collections: (Collection & { sheet: string })[] = objects(toGrid(X, workbook.Sheets[META.collections])).map((r, i) => {
    const id = text(r['id']) || createId('c');
    const fields: Field[] = fieldRows
      .filter((fr) => text(fr['collectionid']) === id)
      .sort((a, b) => num(a['order']) - num(b['order']))
      .map((fr) => ({
        id: text(fr['fieldid']) || createId('f'),
        name: text(fr['name']) || 'Field',
        type: pick(text(fr['type']), FIELD_TYPES, 'text'),
        options: text(fr['choices']).split(';').map((o) => o.trim()).filter(Boolean),
      }));
    return {
      id, name: text(r['name']) || 'List', icon: text(r['icon']) || 'list', tone: pick(text(r['tone']), TONES, 'sage'),
      quickWords: text(r['quickwords']).split(/[,;]/).map((w) => w.trim()).filter(Boolean), order: num(r['order'], i), fields,
      sheet: text(r['sheet']) || text(r['name']),
    };
  });

  const records: PlannerRecord[] = [];
  for (const collection of collections) {
    const grid = toGrid(X, workbook.Sheets[collection.sheet]);
    if (!grid.length) continue;
    const [head, ...body] = grid;
    const columns = head.map((h) => {
      const header = text(h);
      const key = normalizeName(header);
      if (key === 'id') return 'id';
      if (key === 'created') return 'created';
      let field = collection.fields.find((fld) => normalizeName(fld.name) === key);
      if (!field && header) {
        field = { id: createId('f'), name: header, type: 'text', options: [] };
        collection.fields.push(field);
        notes.push(`New column "${header}" in ${collection.sheet} was added as a text field.`);
      }
      return field ?? null;
    });
    const seen = new Set<string>();
    for (const row of body) {
      if (!row.some((c) => c !== null && c !== '')) continue;
      const values: Record<string, CellValue> = {};
      let id = '';
      let created = '';
      columns.forEach((column, i) => {
        if (column === 'id') id = text(row[i]);
        else if (column === 'created') created = text(row[i]);
        else if (column) values[column.id] = readValue(row[i], column.type, column.options);
      });
      for (const fld of collection.fields) if (!(fld.id in values)) values[fld.id] = readValue(null, fld.type);
      if (!id || seen.has(id)) id = createId('r');
      seen.add(id);
      records.push({ id, collectionId: collection.id, values, created: created || new Date().toISOString().slice(0, 19) });
    }
  }

  const pages: Page[] = objects(toGrid(X, workbook.Sheets[META.pages])).map((r, i) => ({
    id: text(r['id']) || createId('p'), title: text(r['title']) || 'Page', icon: text(r['icon']) || 'list',
    locked: bool(r['locked']), hidden: bool(r['hidden']), order: num(r['order'], i),
  }));
  const pageIds = new Set(pages.map((p) => p.id));
  const blocks: Block[] = [];
  objects(toGrid(X, workbook.Sheets[META.blocks])).forEach((r, i) => {
    const type = text(r['type']);
    if (!(BLOCK_TYPES as readonly string[]).includes(type) || !pageIds.has(text(r['pageid']))) {
      notes.push(`Skipped a block of type "${type}" that this version does not know.`);
      return;
    }
    let settings: Record<string, CellValue> = {};
    try {
      const parsed = JSON.parse(text(r['settings']) || '{}');
      if (parsed && typeof parsed === 'object') settings = parsed;
    } catch {
      notes.push(`Block "${text(r['title'])}" had unreadable settings, so defaults were used.`);
    }
    const width = num(r['width'], 6);
    blocks.push({
      id: text(r['id']) || createId('b'), pageId: text(r['pageid']), type: type as Block['type'], title: text(r['title']),
      collectionId: text(r['collectionid']), w: (BLOCK_WIDTHS as readonly number[]).includes(width) ? (width as Block['w']) : 6,
      h: pick(text(r['height']), BLOCK_HEIGHTS, 'auto'), order: num(r['order'], i), settings,
    });
  });

  return { data: upgradePlanner({ version: 2, profile, collections: collections.map(({ sheet: _sheet, ...c }) => c), records, pages, blocks }), notes };
}

/** Any workbook: each sheet becomes a collection, column types are guessed, and a page shows them as tables. */
function importPlainWorkbook(X: XlsxLib, workbook: WorkBook, profile: Profile): DecodeResult {
  const collections: Collection[] = [];
  const records: PlannerRecord[] = [];
  const page: Page = { id: createId('p'), title: 'Imported', icon: 'table', locked: false, hidden: false, order: 0 };
  const blocks: Block[] = [];
  workbook.SheetNames.forEach((sheetName, order) => {
    const grid = toGrid(X, workbook.Sheets[sheetName]);
    if (grid.length < 1) return;
    const [head, ...body] = grid;
    const fields: Field[] = head.map((h, i) => ({ id: createId('f'), name: text(h) || `Column ${i + 1}`, type: guessType(text(h), body.map((r) => r[i])), options: [] }));
    fields.forEach((fld, i) => {
      if (fld.type === 'select') fld.options = [...new Set(body.map((r) => text(r[i])).filter(Boolean))].slice(0, 30);
    });
    const collection: Collection = { id: createId('c'), name: sheetName, icon: 'table', tone: TONES[order % TONES.length], quickWords: [], order, fields };
    collections.push(collection);
    body.filter((r) => r.some((c) => c !== null && c !== '')).forEach((r) => {
      records.push({ id: createId('r'), collectionId: collection.id, created: new Date().toISOString().slice(0, 19), values: Object.fromEntries(fields.map((fld, i) => [fld.id, readValue(r[i], fld.type, fld.options)])) });
    });
    blocks.push({ id: createId('b'), pageId: page.id, type: 'table', title: sheetName, collectionId: collection.id, w: 12, h: 'auto', order, settings: { columns: fields.map((fld) => fld.id).join(','), range: 'all', pageSize: '10', striped: true, searchable: true, totalRow: true, density: 'comfortable', sortDir: 'asc' } });
  });
  return { data: { version: 2, profile, collections, records, pages: [page], blocks }, notes: ['This workbook had no planner layout, so each sheet was imported as a list.'] };
}

/** Guesses a field type from its header and values. */
export function guessType(header: string, values: unknown[]): FieldType {
  const filled = values.filter((v) => v !== null && v !== undefined && v !== '');
  const h = header.toLowerCase();
  if (/date|due|day|when/.test(h)) return 'date';
  if (/time/.test(h) && filled.every((v) => typeof v === 'number' || /^\d{1,2}:\d{2}/.test(String(v)))) return 'time';
  if (!filled.length) return 'text';
  if (filled.every((v) => typeof v === 'boolean' || /^(yes|no|true|false|done|x)$/i.test(String(v)))) return 'checkbox';
  if (filled.every((v) => typeof v === 'number' || /^[₹$€£]?\s?-?[\d,]+(\.\d+)?$/.test(String(v).trim()))) {
    return /amount|price|cost|spent|salary|total|paid|budget|income/.test(h) || filled.some((v) => /^[₹$€£]/.test(String(v))) ? 'money' : 'number';
  }
  if (filled.every((v) => /^https?:\/\//i.test(String(v)))) return 'url';
  const distinct = new Set(filled.map((v) => String(v).trim().toLowerCase()));
  if (filled.length >= 4 && distinct.size <= Math.max(2, Math.floor(filled.length / 3)) && distinct.size <= 12) return 'select';
  return 'text';
}

/** Sheets the planner owns in a workbook: its layout sheets plus one sheet per list. Empty when it is not a planner. */
export function plannerSheetNames(X: XlsxLib, workbook: WorkBook): string[] {
  if (!workbook.Sheets[META.collections]) return [];
  const lists = objects(toGrid(X, workbook.Sheets[META.collections])).map((r) => text(r['sheet'])).filter(Boolean);
  return [...new Set([...Object.values(META), ...lists])].filter((name) => workbook.Sheets[name]);
}

/** Writes the planner into a workbook. Sheets the app does not own are kept as they are. */
export function encodeWorkbook(X: XlsxLib, data: PlannerData, base?: WorkBook): { workbook: WorkBook; bytes: ArrayBuffer } {
  const workbook = base ?? X.utils.book_new();
  // Forget sheets the app wrote last time, so renamed lists do not leave old sheets behind.
  const owned = new Set<string>(Object.values(META));
  if (base?.Sheets[META.collections]) {
    objects(toGrid(X, base.Sheets[META.collections])).forEach((r) => owned.add(text(r['sheet'])));
  }
  for (const name of [...workbook.SheetNames]) {
    if (owned.has(name)) {
      delete workbook.Sheets[name];
      workbook.SheetNames.splice(workbook.SheetNames.indexOf(name), 1);
    }
  }
  const taken = new Set(workbook.SheetNames.map((n) => n.toLowerCase()));
  const sheetOf = new Map<string, string>();
  const ordered = [...data.collections].sort((a, b) => a.order - b.order);
  for (const c of ordered) sheetOf.set(c.id, sheetNameFor(c.name, taken));

  const add = (name: string, grid: CellValue[][], widths?: number[]) => {
    const sheet = X.utils.aoa_to_sheet(grid);
    if (widths) sheet['!cols'] = widths.map((wch) => ({ wch }));
    if (grid.length > 1 && sheet['!ref']) sheet['!autofilter'] = { ref: sheet['!ref'] };
    X.utils.book_append_sheet(workbook, sheet, name);
  };

  for (const c of ordered) {
    const header = [...c.fields.map((fld) => fld.name), 'ID', 'Created'];
    const body = data.records.filter((r) => r.collectionId === c.id).map((r) => [...c.fields.map((fld) => r.values[fld.id] ?? ''), r.id, r.created]);
    add(sheetOf.get(c.id)!, [header, ...body], [...c.fields.map((fld) => Math.max(10, Math.min(36, fld.name.length + 8))), 16, 20]);
  }
  add(META.collections, [['ID', 'Name', 'Sheet', 'Icon', 'Tone', 'Quick words', 'Order'], ...ordered.map((c) => [c.id, c.name, sheetOf.get(c.id)!, c.icon, c.tone, c.quickWords.join(', '), c.order])]);
  add(META.fields, [['Collection ID', 'Field ID', 'Name', 'Type', 'Choices', 'Order'], ...ordered.flatMap((c) => c.fields.map((fld, i) => [c.id, fld.id, fld.name, fld.type, fld.options.join('; '), i]))]);
  add(META.pages, [['ID', 'Title', 'Icon', 'Locked', 'Hidden', 'Order'], ...data.pages.map((p) => [p.id, p.title, p.icon, p.locked, p.hidden, p.order])]);
  add(META.blocks, [['ID', 'Page ID', 'Type', 'Title', 'Collection ID', 'Width', 'Height', 'Order', 'Settings'], ...data.blocks.map((b) => [b.id, b.pageId, b.type, b.title, b.collectionId, b.w, b.h, b.order, JSON.stringify(b.settings)])]);
  add(META.profile, [['Setting', 'Value'], ['Name', data.profile.name], ['Currency', data.profile.currency], ['Theme', data.profile.theme]]);

  const bytes = X.write(workbook, { bookType: 'xlsx', type: 'array', compression: true }) as ArrayBuffer;
  return { workbook, bytes };
}
