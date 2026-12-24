import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BlockHostComponent } from './block-host.component';

describe('BlockHostComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('renders every block on every starter page without errors', () => {
    const store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
    store.addTemplate('reading', true);
    const types = new Set<string>();
    for (const page of store.pages()) {
      for (const block of store.blocks(page.id)) {
        const fixture = TestBed.createComponent(BlockHostComponent);
        fixture.componentRef.setInput('block', block);
        fixture.detectChanges();
        expect(fixture.nativeElement.firstElementChild).not.toBeNull();
        types.add(block.type);
      }
    }
    expect(types.size).toBe(11);
  });
});
