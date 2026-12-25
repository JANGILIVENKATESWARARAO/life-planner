import type { WorkBook } from 'xlsx';
import { XlsxLib, plannerSheetNames } from '../storage/excel-codec';

/* ----------------------------------------------------------------------------
 * Planner <-> Google Sheets, without the network. Pure functions, easy to test.
 * The sheet uses the same layout as the Excel file: one tab per list, plus
 * "_" tabs for pages, blocks, fields and profile. Tabs the planner does not own are kept.
 * ------------------------------------------------------------------------- */

export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
export interface Tab { title: string; grid: Grid; }
export interface RemoteTab { sheetId: number; title: string; rows: number; columns: number; }

/** Accepts a full Google Sheets link or a bare spreadsheet ID. Returns '' when it is neither. */
export function spreadsheetIdFrom(input: string): string {
  const value = input.trim();
  const fromLink = value.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  if (fromLink) return fromLink[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(value) ? value : '';
}

export function sheetUrl(id: string): string {
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

function toCell(value: unknown): Cell {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  return String(value);
}

/** Empty strings become empty cells, and trailing empty cells and rows are dropped, so both sides compare equal. */
export function cleanGrid(rows: readonly (readonly unknown[] | undefined)[] | undefined): Grid {
  const grid = (rows ?? []).map((row) => {
    const cells = (row ?? []).map(toCell);
    while (cells.length && cells[cells.length - 1] === null) cells.pop();
    return cells;
  });
  while (grid.length && !grid[grid.length - 1].length) grid.pop();
  return grid;
}

/** A short fingerprint of the planner tabs, used to notice edits made in Google Sheets. */
export function tabsHash(tabs: readonly Tab[], titles: readonly string[]): string {
  const wanted = new Set(titles.map((t) => t.toLowerCase()));
  const parts = tabs.filter((t) => wanted.has(t.title.toLowerCase()))
    .map((t) => [t.title, cleanGrid(t.grid)] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const json = JSON.stringify(parts);
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, '0')}-${json.length}`;
}

export function workbookFromTabs(X: XlsxLib, tabs: readonly Tab[]): WorkBook {
  const workbook = X.utils.book_new();
  for (const tab of tabs) X.utils.book_append_sheet(workbook, X.utils.aoa_to_sheet(tab.grid.length ? tab.grid : [[]]), tab.title);
  return workbook;
}

export function tabsFromWorkbook(X: XlsxLib, workbook: WorkBook, only?: readonly string[]): Tab[] {
  const names = only ?? workbook.SheetNames;
  return names.filter((name) => workbook.Sheets[name]).map((title) => ({
    title,
    grid: cleanGrid(X.utils.sheet_to_json<unknown[]>(workbook.Sheets[title], { header: 1, raw: true, defval: null, blankrows: true })),
  }));
}

/** The planner tabs in a workbook. Empty when the workbook is not a planner yet. */
export function plannerTabs(X: XlsxLib, workbook: WorkBook): string[] {
  return plannerSheetNames(X, workbook);
}

/** One cell for the Sheets API. Text is written as text, so "=..." never becomes a formula. */
export function cellData(cell: Cell): Record<string, unknown> {
  if (cell === null || cell === '') return {};
  if (typeof cell === 'number') return { userEnteredValue: { numberValue: cell } };
  if (typeof cell === 'boolean') return { userEnteredValue: { boolValue: cell } };
  return { userEnteredValue: { stringValue: cell } };
}

export interface PushPlan {
  /** Planner tabs to write, in order. */
  tabs: readonly Tab[];
  /** Planner tabs as they were before this write (to remove lists you renamed or deleted). */
  previouslyOwned: readonly string[];
  remote: readonly RemoteTab[];
  /** Tabs that hold nothing, like Google's starting "Sheet1". They are removed. */
  emptyTabs: readonly string[];
  newSheetId: () => number;
}

/**
 * One atomic batchUpdate: add or grow tabs, replace their values, then remove tabs the planner
 * no longer owns. If any part is refused, Google applies none of it.
 */
export function pushRequests(plan: PushPlan): Record<string, unknown>[] {
  const byTitle = new Map(plan.remote.map((t) => [t.title.toLowerCase(), t]));
  const owned = new Set(plan.tabs.map((t) => t.title.toLowerCase()));
  const adds: Record<string, unknown>[] = [];
  const writes: Record<string, unknown>[] = [];
  for (const tab of plan.tabs) {
    const width = Math.max(1, ...tab.grid.map((row) => row.length));
    const rows = Math.max(100, tab.grid.length + 50);
    const columns = Math.max(26, width + 2);
    const existing = byTitle.get(tab.title.toLowerCase());
    let sheetId: number;
    if (existing) {
      sheetId = existing.sheetId;
      if (existing.rows < tab.grid.length + 1 || existing.columns < width) {
        adds.push({
          updateSheetProperties: {
            properties: { sheetId, gridProperties: { rowCount: Math.max(existing.rows, rows), columnCount: Math.max(existing.columns, columns) } },
            fields: 'gridProperties.rowCount,gridProperties.columnCount',
          },
        });
      }
    } else {
      sheetId = plan.newSheetId();
      adds.push({ addSheet: { properties: { sheetId, title: tab.title, gridProperties: { rowCount: rows, columnCount: columns, frozenRowCount: 1 } } } });
    }
    // A range with only the sheet ID covers the whole tab, so cells past the new data are cleared too.
    writes.push({ updateCells: { range: { sheetId }, rows: tab.grid.map((row) => ({ values: row.map(cellData) })), fields: 'userEnteredValue' } });
  }
  const removed = new Set<number>();
  const deletes: Record<string, unknown>[] = [];
  for (const title of [...plan.previouslyOwned, ...plan.emptyTabs]) {
    const existing = byTitle.get(title.toLowerCase());
    if (!existing || owned.has(title.toLowerCase()) || removed.has(existing.sheetId)) continue;
    removed.add(existing.sheetId);
    deletes.push({ deleteSheet: { sheetId: existing.sheetId } });
  }
  return [...adds, ...writes, ...deletes];
}

/** A1 range for a whole tab: the title in single quotes, with quotes doubled. */
export function wholeTab(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export function sheetsError(status: number, detail: string): string {
  if (status === 403) return `${detail} Check that the Google Sheets API is turned on for your Google Cloud project and that this Google account can edit the sheet.`;
  if (status === 404) return 'That Google Sheet was not found. Check the link, and that you signed in with the account that owns it.';
  if (status === 429) return 'Google Sheets is busy. The planner will try again in a moment.';
  return detail || `Google Sheets answered ${status}.`;
}
