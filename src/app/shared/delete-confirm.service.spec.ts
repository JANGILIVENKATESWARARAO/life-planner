import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DeleteConfirmService } from './delete-confirm.service';

describe('DeleteConfirmService', () => {
  it('does nothing when canceled, and runs once only after confirmation', () => {
    const confirmation = TestBed.inject(DeleteConfirmService);
    let removed = 0;
    const remove = () => { removed++; };
    confirmation.ask('Delete item?', 'Delete this item?', remove);
    expect(removed).toBe(0);
    confirmation.cancel();
    expect(confirmation.pending()).toBeNull();
    expect(removed).toBe(0);
    confirmation.ask('Delete item?', 'Delete this item?', remove);
    confirmation.confirm();
    confirmation.confirm();
    expect(removed).toBe(1);
    expect(confirmation.pending()).toBeNull();
  });
  it('does not replace an unanswered request with another', () => {
    const confirmation = TestBed.inject(DeleteConfirmService);
    let first = 0;
    let second = 0;
    confirmation.ask('First?', 'First item', () => { first++; });
    confirmation.ask('Second?', 'Second item', () => { second++; });
    confirmation.confirm();
    expect(first).toBe(1);
    expect(second).toBe(0);
  });
});
