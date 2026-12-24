import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PagerComponent } from './pager.component';

describe('PagerComponent', () => {
  it('hides on one page and shows the range on many', () => {
    const fixture = TestBed.createComponent(PagerComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    fixture.componentRef.setInput('pages', 6);
    fixture.componentRef.setInput('page', 2);
    fixture.componentRef.setInput('from', 6);
    fixture.componentRef.setInput('to', 10);
    fixture.componentRef.setInput('total', 30);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('6 to 10 of 30');
    expect(fixture.nativeElement.querySelector('[aria-current="page"]').textContent.trim()).toBe('2');
  });
});
