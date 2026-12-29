import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { PageViewComponent } from './page-view.component';
import { INSIGHT_CARDS } from '../../core/domain/insight-cards';

describe('PageViewComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('opens Money without a warning and lets one eye show and hide all amounts', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', 'p-money');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="dialog"]')).toBeNull();
    expect(element.querySelectorAll('app-block-frame').length).toBe(store.blocks('p-money').length);
    // Amounts are hidden; counts like "3 items" still show.
    expect(element.textContent).not.toMatch(/₹\s?\d/);
    expect(element.querySelectorAll('ui-secret').length).toBeGreaterThan(3);
    expect(element.querySelectorAll('ui-secret button').length).toBe(0);
    expect(element.querySelectorAll('button[aria-label="Show all amounts"]').length).toBe(1);
    const eye = element.querySelector<HTMLButtonElement>('button[aria-label="Show all amounts"]')!;
    eye.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('ui-secret .sr-only').length).toBe(0);
    expect(element.textContent).toMatch(/₹\s?\d/);
    eye.click();
    fixture.detectChanges();
    expect(element.textContent).not.toMatch(/₹\s?\d/);
    // Leave while revealed: returning must start hidden again.
    eye.click();
    fixture.detectChanges();
    expect(element.textContent).toMatch(/₹\s?\d/);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    fixture.componentRef.setInput('pageId', 'p-money');
    fixture.detectChanges();
    expect(element.querySelector('[role="dialog"]')).toBeNull();
    expect(element.querySelector('app-block-frame')).not.toBeNull();
    expect(element.querySelector('button[aria-label="Show all amounts"]')).not.toBeNull();
    expect(element.textContent).not.toMatch(/₹\s?\d/);
  });

  it('shows amounts normally on other pages', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ui-secret')).toBeNull();
  });

  it('keeps a renamed Money template masked without a warning', () => {
    store.addTemplate('money', true);
    const copy = store.pages().find((page) => page.title === 'Money' && page.id !== 'p-money')!;
    expect(copy).toBeTruthy();
    store.updatePage(copy.id, { title: 'Personal budget', icon: 'list' });
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', copy.id);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="dialog"]')).toBeNull();
    expect(element.querySelector('app-block-frame')).not.toBeNull();
    expect(element.querySelector('button[aria-label="Show all amounts"]')).not.toBeNull();
    expect(element.textContent).not.toMatch(/₹\s?\d/);
  });

  it('shows Hydraa without a duplicate Today water card', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    const water = store.blocks('p-today').find((block) => block.type === 'counter');
    fixture.componentRef.setInput('pageId', 'p-hydra');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')?.textContent).toBe('Hydraa');
    expect(el.querySelector('app-counter-block')).toBeNull();
    expect(el.querySelectorAll('app-block-frame')).toHaveLength(store.blocks('p-hydra').length);
    expect(store.blocks('p-today').find((block) => block.type === 'counter')?.id).toBe(water?.id);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    expect(el.querySelector('app-counter-block')).not.toBeNull();
  });

  it('renders Insights as separate blocks and reorders just the card that was moved', () => {
    const fixture = TestBed.createComponent(PageViewComponent);
    fixture.componentRef.setInput('pageId', 'p-insights');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('app-block-frame app-insights-block')).toHaveLength(INSIGHT_CARDS.length);
    expect(el.querySelectorAll('app-insights-block h2')).toHaveLength(INSIGHT_CARDS.length);
    expect(fixture.componentInstance.hasAmounts()).toBe(true);
    const before = store.blocks('p-insights');
    fixture.componentInstance.drop({ previousIndex: 1, currentIndex: 4 } as never);
    expect(store.blocks('p-insights')[4].id).toBe(before[1].id);
    expect(store.blocks('p-insights')[0].id).toBe(before[0].id);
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
