import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { EmbedKeeperService } from '../../shell/embed-keeper/embed-keeper.service';
import { EmbedBlockComponent, safeEmbedUrl } from './embed-block.component';

describe('EmbedBlockComponent', () => {
  beforeEach(() => TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false));

  it('only shows https pages (or a local app)', () => {
    expect(safeEmbedUrl('https://jangilihydraa.netlify.app/')).toBe('https://jangilihydraa.netlify.app/');
    expect(safeEmbedUrl('jangilihydraa.netlify.app')).toBe('https://jangilihydraa.netlify.app/');
    expect(safeEmbedUrl('http://localhost:4300/')).toBe('http://localhost:4300/');
    expect(safeEmbedUrl('http://example.com')).toBe('');
    expect(safeEmbedUrl('javascript:alert(1)')).toBe('');
    expect(safeEmbedUrl('')).toBe('');
  });

  it('shows Hydraa on its own page', () => {
    const store = TestBed.inject(PlannerStore);
    const fixture = TestBed.createComponent(EmbedBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-hydra')[0]);
    fixture.detectChanges();
    const keeper = TestBed.inject(EmbedKeeperService);
    expect(keeper.active()?.url).toBe('https://jangilihydraa.netlify.app/');
    expect(keeper.kept()).toContain('https://jangilihydraa.netlify.app/');
    fixture.destroy();
    expect(keeper.active()).toBeNull();
    expect(keeper.kept()).toContain('https://jangilihydraa.netlify.app/');
  });
});
