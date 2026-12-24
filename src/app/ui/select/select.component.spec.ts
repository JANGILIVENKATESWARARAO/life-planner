import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SelectComponent } from './select.component';

describe('SelectComponent', () => {
  it('shows the current choice and emits a new one', () => {
    const fixture = TestBed.createComponent(SelectComponent);
    fixture.componentRef.setInput('choices', [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]);
    fixture.componentRef.setInput('value', 'b');
    fixture.detectChanges();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select');
    expect(select.value).toBe('b');
    let picked = '';
    fixture.componentInstance.valueChange.subscribe((v) => (picked = v));
    select.value = 'a';
    select.dispatchEvent(new Event('change'));
    expect(picked).toBe('a');
  });
});
