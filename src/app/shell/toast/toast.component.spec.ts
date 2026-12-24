import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ToastComponent } from './toast.component';

describe('ToastComponent', () => {
  it('offers Undo after a delete and brings the item back', () => {
    const store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
    const fixture = TestBed.createComponent(ToastComponent);
    const id = store.records('c-tasks')[0].id;
    store.removeRecord(id);
    fixture.detectChanges();
    const undo = [...fixture.nativeElement.querySelectorAll('button')].find((b) => (b as HTMLElement).textContent?.trim() === 'Undo') as HTMLButtonElement;
    expect(undo).not.toBeNull();
    undo.click();
    expect(store.records('c-tasks').some((r) => r.id === id)).toBe(true);
  });
});
