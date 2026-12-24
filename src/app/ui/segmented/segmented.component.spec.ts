import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SegmentedComponent } from './segmented.component';

describe('SegmentedComponent', () => {
  it('marks the picked choice', () => {
    const fixture = TestBed.createComponent(SegmentedComponent);
    fixture.componentRef.setInput('label', 'Width');
    fixture.componentRef.setInput('choices', [{ value: '6', label: 'Half' }, { value: '12', label: 'Full' }]);
    fixture.componentRef.setInput('value', '12');
    fixture.detectChanges();
    const checked = fixture.nativeElement.querySelector('[aria-checked="true"]');
    expect(checked.textContent.trim()).toBe('Full');
  });
});
