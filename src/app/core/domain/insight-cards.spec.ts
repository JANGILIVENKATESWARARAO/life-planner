import { describe, expect, it } from 'vitest';
import { INSIGHT_CARDS, splitLegacyInsights } from './insight-cards';
import { Block } from './model';

const old: Block = { id: 'old-insights', pageId: 'p-insights', type: 'insights', title: 'My morning', collectionId: '', w: 12, h: 'auto', order: 1, settings: {} };

describe('independent Insights cards', () => {
  it('upgrades old dashboards in place once and keeps surrounding blocks intact', () => {
    const before: Block = { ...old, id: 'intro', type: 'note', order: 0 };
    const after: Block = { ...old, id: 'old-insights-category', type: 'note', order: 2 };
    const outside: Block = { ...before, id: 'elsewhere', pageId: 'p-today' };
    const blocks = splitLegacyInsights([after, outside, old, before]);
    const page = blocks.filter((b) => b.pageId === old.pageId);
    expect(page[0]).toEqual(before);
    expect(page[1]).toMatchObject({ id: old.id, title: old.title, settings: { card: 'overview' } });
    expect(page.at(-1)).toMatchObject({ id: after.id, type: after.type });
    expect(blocks.find((b) => b.id === outside.id)).toBe(outside);
    expect(new Set(blocks.map((b) => b.id)).size).toBe(blocks.length);
    expect(page.filter((b) => b.type === 'insights').map((b) => [b.settings['card'], b.w]))
      .toEqual(INSIGHT_CARDS.map((card) => [card.value, card.width]));
    expect(splitLegacyInsights(blocks)).toBe(blocks);
  });
});
