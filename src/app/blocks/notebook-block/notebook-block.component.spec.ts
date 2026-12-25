import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { NotebookBlockComponent } from './notebook-block.component';

describe('NotebookBlockComponent', () => {
  let store: PlannerStore;

  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  function create() {
    const block = store.blocks('p-notebook')[0];
    const fixture = TestBed.createComponent(NotebookBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    return fixture;
  }

  it('lists notes with pinned ones first', () => {
    const notebook = create().componentInstance;
    expect(notebook.notes().length).toBe(2);
    expect(notebook.notes()[0].pinned).toBe(true);
    expect(notebook.notes()[0].preview).toContain('Write anything here');
  });

  it('does not create notes with only whitespace or empty formatting', () => {
    const notebook = create().componentInstance;
    const count = store.records('c-notes').length;
    notebook.newNote();
    notebook.newTitle.set('  ');
    notebook.newContent.set('<p>&nbsp;<br></p>');
    expect(notebook.canSaveNew()).toBe(false);
    notebook.saveNew();
    notebook.cancelNew();
    expect(store.records('c-notes').length).toBe(count);
    notebook.newNote();
    notebook.newContent.set('<p>Body without a title</p>');
    notebook.saveNew();
    expect(store.records('c-notes').length).toBe(count + 1);
    expect(notebook.content()).toBe('<p>Body without a title</p>');
  });

  it('saves typing a moment later and stamps the date', () => {
    vi.useFakeTimers();
    const notebook = create().componentInstance;
    notebook.newNote();
    notebook.newTitle.set('Shopping');
    notebook.saveNew();
    const id = notebook.current()!.record.id;
    notebook.edit('<p>Buy <strong>milk</strong></p>');
    expect(store.records('c-notes').find((r) => r.id === id)?.values['content']).toBe('');
    vi.advanceTimersByTime(700);
    const saved = store.records('c-notes').find((r) => r.id === id)!;
    expect(saved.values['content']).toBe('<p>Buy <strong>milk</strong></p>');
    expect(saved.values['updated']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    vi.useRealTimers();
  });

  it('renames, pins and deletes a note', () => {
    const notebook = create().componentInstance;
    notebook.open(notebook.notes()[1].record.id);
    notebook.rename('Japan trip');
    expect(notebook.current()!.title).toBe('Japan trip');
    notebook.togglePin();
    expect(notebook.current()!.pinned).toBe(true);
    const count = store.records('c-notes').length;
    notebook.remove();
    expect(store.records('c-notes').length).toBe(count);
    TestBed.inject(DeleteConfirmService).confirm();
    expect(store.records('c-notes').length).toBe(count - 1);
  });
});
