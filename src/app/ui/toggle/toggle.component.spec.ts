import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ToggleComponent } from './toggle.component';

describe('ToggleComponent', () => {
  it('reports the opposite state when clicked', () => {
    const fixture = TestBed.createComponent(ToggleComponent);
    fixture.componentRef.setInput('label', 'Striped rows');
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();
    let next: boolean | undefined;
    fixture.componentInstance.checkedChange.subscribe((v) => (next = v));
    fixture.nativeElement.querySelector('button').click();
    expect(next).toBe(false);
  });
});
