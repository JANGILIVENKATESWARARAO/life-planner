import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TextareaComponent } from './textarea.component';

describe('TextareaComponent', () => {
  it('emits the text when you leave the box', () => {
    const fixture = TestBed.createComponent(TextareaComponent);
    fixture.componentRef.setInput('label', 'Note');
    fixture.detectChanges();
    let text = '';
    fixture.componentInstance.committed.subscribe((v) => (text = v));
    const box: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
    box.value = 'Small steps';
    box.dispatchEvent(new Event('change'));
    expect(text).toBe('Small steps');
  });
});
