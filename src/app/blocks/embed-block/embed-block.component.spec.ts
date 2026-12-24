import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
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

  it('shows Hydra on its own page', () => {
    const store = TestBed.inject(PlannerStore);
    const fixture = TestBed.createComponent(EmbedBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-hydra')[0]);
    fixture.detectChanges();
    const frame: HTMLIFrameElement = fixture.nativeElement.querySelector('iframe');
    expect(frame.src).toBe('https://jangilihydraa.netlify.app/');
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts');
  });
});
