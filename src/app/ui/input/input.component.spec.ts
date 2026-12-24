import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { InputComponent } from './input.component';

describe('InputComponent', () => {
  it('links the label to the box and emits on change', () => {
    const fixture = TestBed.createComponent(InputComponent);
    fixture.componentRef.setInput('label', 'Title');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const box = element.querySelector('input')!;
    expect(element.querySelector('label')!.htmlFor).toBe(box.id);
    let committed = '';
    fixture.componentInstance.committed.subscribe((v) => (committed = v));
    box.value = 'Hello';
    box.dispatchEvent(new Event('change'));
    expect(committed).toBe('Hello');
  });
});
