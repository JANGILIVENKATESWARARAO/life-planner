import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RICH_TEXT_TOOLS, RichTextComponent, safeLink } from './rich-text.component';

describe('RichTextComponent', () => {
  it('has no italic tool', () => {
    expect(RICH_TEXT_TOOLS.some((t) => /italic/i.test(t.id + t.label))).toBe(false);
  });

  it('only keeps web and mail links', () => {
    expect(safeLink('example.com')).toBe('https://example.com');
    expect(safeLink('mailto:me@example.com')).toBe('mailto:me@example.com');
    expect(safeLink('javascript:alert(1)')).toBe('');
    expect(safeLink('  ')).toBe('');
  });

  it('draws a labelled toolbar', () => {
    const fixture = TestBed.createComponent(RichTextComponent);
    fixture.componentRef.setInput('label', 'Note');
    fixture.detectChanges();
    const toolbar: HTMLElement = fixture.nativeElement.querySelector('[role="toolbar"]');
    expect(toolbar.getAttribute('aria-label')).toBe('Note formatting');
    const labels = [...toolbar.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'));
    expect(RICH_TEXT_TOOLS.every((tool) => labels.includes(tool.label))).toBe(true);
    // One button per tool, plus the voice button.
    expect(labels.length).toBe(RICH_TEXT_TOOLS.length + 1);
    expect(toolbar.querySelector('ui-voice-button')).not.toBeNull();
  });
});
