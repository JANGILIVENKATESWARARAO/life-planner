import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MarkdownViewComponent } from './markdown-view.component';

describe('MarkdownViewComponent', () => {
  it('draws lists and bold text, and never runs HTML', () => {
    const fixture = TestBed.createComponent(MarkdownViewComponent);
    fixture.componentRef.setInput('text', '**Today**\n\n- Walk\n- Read\n\n<img src=x onerror=alert(1)>');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('strong')?.textContent).toBe('Today');
    expect(el.querySelectorAll('li').length).toBe(2);
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(el.querySelector('em, i')).toBeNull();
  });
});
