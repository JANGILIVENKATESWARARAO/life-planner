import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DialogComponent } from './dialog.component';

describe('DialogComponent', () => {
  it('closes when the dimmed area is clicked, not the dialog', () => {
    const fixture = TestBed.createComponent(DialogComponent);
    fixture.detectChanges();
    let count = 0;
    fixture.componentInstance.closed.subscribe(() => count++);
    fixture.nativeElement.querySelector('[role="dialog"]').click();
    expect(count).toBe(0);
    fixture.nativeElement.querySelector('div').click();
    expect(count).toBe(1);
    fixture.nativeElement.querySelector('[aria-label="Close dialog"]').click();
    expect(count).toBe(2);
  });
});
