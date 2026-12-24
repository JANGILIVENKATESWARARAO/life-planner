import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { GalleryBlockComponent } from './gallery-block.component';

describe('GalleryBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('shows one card per goal plus the add card, and marks achieved goals', () => {
    const block = store.blocks('p-vision').find((b) => b.type === 'gallery')!;
    const fixture = TestBed.createComponent(GalleryBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(7);
    expect([...fixture.nativeElement.querySelectorAll('span')].filter((s) => (s as HTMLElement).textContent?.trim() === 'Achieved').length).toBe(1);
  });
});
