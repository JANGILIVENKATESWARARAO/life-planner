import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { TableBlockComponent } from './table-block.component';

describe('TableBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('shows 5 rows a page, a total row and pages through the rest', () => {
    const block = store.blocks('p-money').find((b) => b.type === 'table')!;
    const fixture = TestBed.createComponent(TableBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('tbody tr').length).toBe(5);
    expect(element.querySelector('tfoot')).not.toBeNull();
    expect(element.textContent).toContain('1 to 5 of');
    (element.querySelector('button[aria-label="Next page"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(element.textContent).toContain('6 to 10 of');
  });
});
