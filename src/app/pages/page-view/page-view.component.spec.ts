import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { PageViewComponent } from './page-view.component';

describe('PageViewComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('renders the page blocks and turns on editing tools', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', 'p-money');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('app-block-frame').length).toBe(store.blocks('p-money').length);
    expect(element.querySelector('[role="toolbar"]')).toBeNull();
    fixture.componentInstance.toggleEditing();
    fixture.detectChanges();
    expect(element.querySelectorAll('[role="toolbar"]').length).toBe(store.blocks('p-money').length);
  });

  it('saves a new order after a drop', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    const before = store.blocks('p-today').map((b) => b.id);
    fixture.componentInstance.drop({ previousIndex: 0, currentIndex: 2 } as never);
    const after = store.blocks('p-today').map((b) => b.id);
    expect(after[2]).toBe(before[0]);
  });
});
