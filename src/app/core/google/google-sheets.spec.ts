import { describe, expect, it } from 'vitest';
import { cellData, cleanGrid, pushRequests, spreadsheetIdFrom, tabsHash, wholeTab } from './google-sheets';

describe('google-sheets helpers', () => {
  it('reads the sheet ID from a link or a bare ID', () => {
    const id = '11fnLihUayBPFJf82eKTMjtDDgAIb4R7mDvoBynOmPkg';
    expect(spreadsheetIdFrom(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=0#gid=0`)).toBe(id);
    expect(spreadsheetIdFrom(` ${id} `)).toBe(id);
    expect(spreadsheetIdFrom('not a sheet')).toBe('');
  });

  it('cleans empty cells and rows so both sides compare equal', () => {
    expect(cleanGrid([['a', '', null], [], ['', undefined], ['b', 2, true]])).toEqual([['a'], [], [], ['b', 2, true]]);
    expect(cleanGrid([['x'], [''], []])).toEqual([['x']]);
  });

  it('gives the same fingerprint for the same planner tabs only', () => {
    const tabs = [{ title: 'Tasks', grid: [['Task'], ['Pay rent']] }, { title: 'Mine', grid: [['hello']] }];
    const same = [{ title: 'Mine', grid: [['other']] }, { title: 'Tasks', grid: [['Task', ''], ['Pay rent']] }];
    expect(tabsHash(tabs, ['Tasks'])).toBe(tabsHash(same, ['Tasks']));
    expect(tabsHash(tabs, ['Tasks'])).not.toBe(tabsHash([{ title: 'Tasks', grid: [['Task'], ['Pay rent!']] }], ['Tasks']));
  });

  it('writes text as text, so a value starting with = never becomes a formula', () => {
    expect(cellData('=SUM(A1)')).toEqual({ userEnteredValue: { stringValue: '=SUM(A1)' } });
    expect(cellData(4)).toEqual({ userEnteredValue: { numberValue: 4 } });
    expect(cellData(false)).toEqual({ userEnteredValue: { boolValue: false } });
    expect(cellData(null)).toEqual({});
  });

  it('quotes tab names for ranges', () => {
    expect(wholeTab("Jangili's list")).toBe("'Jangili''s list'");
  });

  it('adds new tabs, grows small ones, then removes old planner tabs and empty Sheet1', () => {
    let next = 50;
    const requests = pushRequests({
      tabs: [{ title: 'Tasks', grid: [['Task'], ['A'], ['B']] }, { title: '_Pages', grid: [['ID']] }],
      previouslyOwned: ['Chores', 'Tasks'],
      remote: [
        { sheetId: 0, title: 'Sheet1', rows: 1000, columns: 26 },
        { sheetId: 1, title: 'Tasks', rows: 2, columns: 26 },
        { sheetId: 2, title: 'Chores', rows: 100, columns: 26 },
        { sheetId: 3, title: 'My notes', rows: 100, columns: 26 },
      ],
      emptyTabs: ['Sheet1'],
      newSheetId: () => next++,
    });
    const kinds = requests.map((r) => Object.keys(r)[0]);
    expect(kinds).toEqual(['updateSheetProperties', 'addSheet', 'updateCells', 'updateCells', 'deleteSheet', 'deleteSheet']);
    expect(JSON.stringify(requests)).not.toContain('"sheetId":3}');
    expect(requests.filter((r) => 'deleteSheet' in r).map((r) => (r['deleteSheet'] as { sheetId: number }).sheetId)).toEqual([2, 0]);
  });
});
