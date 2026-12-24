import { describe, expect, it } from 'vitest';
import { starterPlanner } from '../domain/templates';
import { mergePlanner } from './excel-sync.service';

describe('mergePlanner', () => {
  it('adds imported lists and pages after the current ones', () => {
    const a = starterPlanner({ name: 'A', currency: 'INR', theme: 'light' }, false, '2026-12-24');
    const b = { ...a, collections: [{ ...a.collections[0], id: 'c-new', order: 0 }], pages: [{ ...a.pages[0], id: 'p-new', locked: false, order: 0 }], blocks: [], records: [] };
    const merged = mergePlanner(a, b);
    expect(merged.collections.at(-1)!.order).toBe(a.collections.length);
    expect(merged.pages.at(-1)!.id).toBe('p-new');
    expect(merged.pages.length).toBe(a.pages.length + 1);
  });
});
