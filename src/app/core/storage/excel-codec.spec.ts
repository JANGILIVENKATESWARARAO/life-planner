import { describe, expect, it } from 'vitest';
import * as X from 'xlsx';
import { starterPlanner } from '../domain/templates';
import { decodeWorkbook, encodeWorkbook, guessType, sheetNameFor } from './excel-codec';

const profile = { name: 'T', currency: 'INR', theme: 'light' as const };

describe('Excel codec', () => {
  it('writes and reads back the whole planner', () => {
    const data = starterPlanner(profile, true, '2026-12-24');
    const { bytes } = encodeWorkbook(X, data);
    const back = decodeWorkbook(X, X.read(bytes, { type: 'array' }), profile).data;
    expect(back.records.length).toBe(data.records.length);
    expect(back.blocks.map((b) => b.id).sort()).toEqual(data.blocks.map((b) => b.id).sort());
    expect(back.collections.map((c) => c.fields.length)).toEqual(data.collections.map((c) => c.fields.length));
  });
  it('turns a new Excel column into a field', () => {
    const data = starterPlanner(profile, true, '2026-12-24');
    const workbook = X.read(encodeWorkbook(X, data).bytes, { type: 'array' });
    const grid = X.utils.sheet_to_json<unknown[]>(workbook.Sheets['Expenses'], { header: 1 });
    grid[0].push('Paid with');
    workbook.Sheets['Expenses'] = X.utils.aoa_to_sheet(grid);
    const back = decodeWorkbook(X, workbook, profile).data;
    expect(back.collections.find((c) => c.id === 'c-expenses')!.fields.some((f) => f.name === 'Paid with')).toBe(true);
  });
  it('guesses column types for plain workbooks', () => {
    expect(guessType('Due date', ['2026-12-01'])).toBe('date');
    expect(guessType('Amount', [100, 250])).toBe('money');
    expect(guessType('Paid', ['yes', 'no'])).toBe('checkbox');
  });
  it('makes safe, unique sheet names', () => {
    const taken = new Set<string>();
    expect(sheetNameFor('Money: 2027/Q1', taken)).toBe('Money  2027 Q1');
    expect(sheetNameFor('Money: 2027/Q1', taken)).toBe('Money  2027 Q1 2');
  });
});
