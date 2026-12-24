import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EmbedKeeperService } from './embed-keeper.service';

describe('EmbedKeeperService', () => {
  it('keeps the three most recent sites and shows only the active one', () => {
    const keeper = TestBed.inject(EmbedKeeperService);
    ['https://a.test/', 'https://b.test/', 'https://c.test/', 'https://d.test/'].forEach((u) => keeper.keep(u));
    expect(keeper.kept()).toEqual(['https://b.test/', 'https://c.test/', 'https://d.test/']);
    const el = document.createElement('div');
    keeper.show({ url: 'https://b.test/', title: 'B', el });
    expect(keeper.kept().at(-1)).toBe('https://b.test/');
    expect(keeper.active()?.el).toBe(el);
    keeper.hide(document.createElement('div'));
    expect(keeper.active()).not.toBeNull();
    keeper.hide(el);
    expect(keeper.active()).toBeNull();
  });
});
