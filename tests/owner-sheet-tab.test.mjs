import assert from 'node:assert/strict';
import test from 'node:test';
import { clearOwnerSheetTab, loadOwnerSheetTab, saveOwnerSheetTab } from '../src/app/core/google/owner-sheet-tab.ts';

class MemoryStorage {
  data = new Map();
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, value); }
  removeItem(key) { this.data.delete(key); }
}

const now = 2_000_000;
const saved = { owner: 'JangiliBuilds', clientId: 'client-a', sheetId: 'sheet-a', token: 'fake-token', expires: now + 1000 };
const load = (storage, owner = saved.owner, client = saved.clientId, sheet = saved.sheetId, time = now) =>
  loadOwnerSheetTab(storage, owner, client, sheet, time);

test('restores a valid session only for the verified owner, client and sheet', () => {
  const storage = new MemoryStorage();
  assert.equal(saveOwnerSheetTab(storage, saved), true);
  assert.deepEqual(load(storage), { ...saved, owner: 'jangilibuilds' });
  assert.equal(load(storage, 'other-owner'), null);
  assert.equal(load(storage), null);
});

test('rejects a different client, different sheet, or expired session', () => {
  for (const [owner, client, sheet, time] of [
    [saved.owner, 'client-b', saved.sheetId, now], [saved.owner, saved.clientId, 'sheet-b', now],
    [saved.owner, saved.clientId, saved.sheetId, saved.expires],
  ]) {
    const storage = new MemoryStorage();
    assert.equal(saveOwnerSheetTab(storage, saved), true);
    assert.equal(load(storage, owner, client, sheet, time), null);
    assert.equal(load(storage), null);
  }
});

test('clears on sign-out and rejects corrupt or incomplete data', () => {
  const storage = new MemoryStorage();
  saveOwnerSheetTab(storage, saved);
  clearOwnerSheetTab(storage);
  assert.equal(load(storage), null);
  storage.setItem('planner-owner-sheet-tab-v1', '{');
  assert.equal(load(storage), null);
  assert.equal(saveOwnerSheetTab(storage, { ...saved, token: '' }), false);
  assert.equal(saveOwnerSheetTab(storage, { ...saved, expires: Infinity }), false);
});

test('another independent tab has no session, and blocked storage fails safely', () => {
  const tabA = new MemoryStorage();
  const tabB = new MemoryStorage();
  saveOwnerSheetTab(tabA, saved);
  assert.equal(load(tabB), null);
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(saveOwnerSheetTab(blocked, saved), false);
  assert.equal(load(blocked), null);
  assert.doesNotThrow(() => clearOwnerSheetTab(blocked));
});
