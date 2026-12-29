import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../storage/planner-store.service';
import { FakeSheets } from './fake-sheets';
import { GoogleCalendarService } from './google-calendar.service';
import { GoogleSheetsSyncService } from './google-sheets-sync.service';

const LINK = 'https://docs.google.com/spreadsheets/d/11fnLihUayBPFJf82eKTMjtDDgAIb4R7mDvoBynOmPkg/edit?gid=0#gid=0';

describe('GoogleSheetsSyncService', () => {
  let store: PlannerStore;
  let sheets: GoogleSheetsSyncService;
  let fake: FakeSheets;

  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
    fake = new FakeSheets();
    sheets = TestBed.inject(GoogleSheetsSyncService);
    sheets.fetcher = fake.fetch;
    sheets.authorize = async () => ({ access_token: 't', expires_in: 3600 });
  });

  const taskTitles = () => JSON.stringify(fake.tab('Tasks')?.cells ?? []);

  it('blocks guest access and starts the owner from the sheet without uploading samples', async () => {
    store.start({ name: 'Owner', currency: 'INR', theme: 'light' }, false);
    store.addRecord('c-tasks', { title: 'Only in Sheets' });
    await sheets.connect(LINK);
    await sheets.unlink();
    fake.calls.length = 0;
    store.beginSession('guest');
    expect(await sheets.connect(LINK)).toBe(false);
    expect(await sheets.openOwner()).toBe(false);
    await sheets.flush();
    expect(fake.calls).toEqual([]);

    store.beginSession('landing');
    expect(await sheets.openOwner()).toBe(false);
    store.beginSession('owner');
    expect(await sheets.openOwner()).toBe(true);
    expect(store.session()).toBe('owner');
    expect(store.records('c-tasks').map((record) => record.values['title'])).toEqual(['Only in Sheets']);
    expect(fake.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('restores a verified owner on reload without a Google popup or Sheet writes', async () => {
    const google = TestBed.inject(GoogleCalendarService);
    await google.ready;
    google.setClientId('123-abc.apps.googleusercontent.com');
    store.start({ name: 'Owner', currency: 'INR', theme: 'light' }, false);
    store.addRecord('c-tasks', { title: 'Stored in Sheets' });
    await sheets.connect(LINK);
    await sheets.unlink();
    store.beginSession('owner');
    sheets.setOwnerAccount('JangiliBuilds');
    expect(await sheets.openOwner()).toBe(true);

    // A new service represents a reload in the same tab.
    store.beginSession('landing');
    store.beginSession('owner');
    const reloaded = TestBed.runInInjectionContext(() => new GoogleSheetsSyncService());
    reloaded.fetcher = fake.fetch;
    reloaded.authorize = async () => { throw new Error('A popup must not open'); };
    reloaded.setOwnerAccount('JangiliBuilds');
    fake.calls.length = 0;
    expect(await reloaded.restoreOwner()).toBe(true);
    expect(store.records('c-tasks').map((record) => record.values['title'])).toEqual(['Stored in Sheets']);
    expect(fake.calls.some((call) => call.startsWith('POST'))).toBe(false);
    await reloaded.unlink();
    expect(await reloaded.restoreOwner()).toBe(false);
  });

  it('does not restore an owner token in guest mode', async () => {
    store.beginSession('guest');
    sheets.setOwnerAccount('JangiliBuilds');
    fake.calls.length = 0;
    expect(await sheets.restoreOwner()).toBe(false);
    expect(fake.calls).toEqual([]);
  });

  it('writes the planner to an empty sheet and removes Sheet1', async () => {
    expect(await sheets.connect(LINK)).toBe(true);
    expect(sheets.status()).toBe('saved');
    const titles = fake.tabs.map((t) => t.title);
    expect(titles).not.toContain('Sheet1');
    expect(titles).toEqual(expect.arrayContaining(['_Pages', '_Blocks', '_Fields', 'Tasks']));
  });

  it('saves a new row from the browser', async () => {
    await sheets.connect(LINK);
    store.addRecord('c-tasks', { title: 'Buy milk' });
    await sheets.flush();
    expect(sheets.status()).toBe('saved');
    expect(taskTitles()).toContain('Buy milk');
  });

  it('loads an edit made in Google Sheets', async () => {
    await sheets.connect(LINK);
    store.addRecord('c-tasks', { title: 'Buy milk' });
    await sheets.flush();
    const tab = fake.tab('Tasks')!;
    const column = tab.cells[0].indexOf('Task');
    const row = tab.cells.findIndex((r) => r[column] === 'Buy milk');
    fake.set('Tasks', row, column, 'Buy milk and bread');
    await sheets.reloadFromSheet();
    expect(store.records('c-tasks').some((r) => r.values['title'] === 'Buy milk and bread')).toBe(true);
  });

  it('asks before overwriting when both sides changed', async () => {
    await sheets.connect(LINK);
    const tab = fake.tab('Tasks')!;
    fake.set('Tasks', 1, tab.cells[0].indexOf('Task'), 'Changed in the sheet');
    store.addRecord('c-tasks', { title: 'Changed in the browser' });
    await sheets.flush();
    expect(sheets.status()).toBe('choose');
    await sheets.keepBrowser();
    expect(sheets.status()).toBe('saved');
    expect(taskTitles()).toContain('Changed in the browser');
    expect(taskTitles()).not.toContain('Changed in the sheet');
  });

  it('asks you to sign in again when Google says the access ran out', async () => {
    await sheets.connect(LINK);
    store.addRecord('c-tasks', { title: 'Later' });
    fake.failNext = 401;
    await sheets.flush();
    expect(sheets.status()).toBe('reconnect');
    await sheets.reconnect();
    expect(sheets.status()).toBe('saved');
    expect(taskTitles()).toContain('Later');
  });

  it('keeps tabs the planner does not own', async () => {
    fake.tabs.push({ sheetId: 7, title: 'My notes', rows: 10, columns: 5, cells: [['hello']] });
    await sheets.connect(LINK);
    expect(fake.tab('My notes')?.cells).toEqual([['hello']]);
  });
});
