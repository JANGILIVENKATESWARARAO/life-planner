import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { PageDialogComponent } from './page-dialog.component';

describe('PageDialogComponent', () => {
  let store: PlannerStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: '', currency: 'INR', theme: 'light' }, false);
  });

  it('creates a page with the icon you pick', () => {
    const fixture = TestBed.createComponent(PageDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    dialog.setTitle('Travel');
    dialog.setIcon('plane');
    dialog.save();
    const page = store.pages().at(-1);
    expect(page?.title).toBe('Travel');
    expect(page?.icon).toBe('plane');
  });

  it('changes the icon of an existing page', () => {
    const fixture = TestBed.createComponent(PageDialogComponent);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    fixture.componentInstance.setIcon('coffee');
    fixture.componentInstance.save();
    expect(store.page('p-today')?.icon).toBe('coffee');
    expect(store.page('p-today')?.title).toBe('Today');
  });
});
