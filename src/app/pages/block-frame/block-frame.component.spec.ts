import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BlockFrameComponent, nearestWidth } from './block-frame.component';

describe('BlockFrameComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('snaps a pulled width to the nearest allowed width', () => {
    expect(nearestWidth(5.2)).toBe(6);
    expect(nearestWidth(9.4)).toBe(8);
    expect(nearestWidth(11)).toBe(12);
    expect(nearestWidth(1)).toBe(3);
  });

  it('shows tools only in edit mode and resizes with the arrow keys', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'counter')!;
    const fixture = TestBed.createComponent(BlockFrameComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="toolbar"]')).toBeNull();
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    const edge: HTMLButtonElement = fixture.nativeElement.querySelector('[role="slider"]');
    edge.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(store.blocks('p-today').find((b) => b.id === block.id)!.w).toBe(6);
  });
});
