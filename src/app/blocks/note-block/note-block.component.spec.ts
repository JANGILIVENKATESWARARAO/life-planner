import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { NoteBlockComponent } from './note-block.component';

describe('NoteBlockComponent', () => {
  it('shows the note text, large when asked', () => {
    const fixture = TestBed.createComponent(NoteBlockComponent);
    fixture.componentRef.setInput('block', { id: 'b', pageId: 'p', type: 'note', title: 'Note', collectionId: '', w: 4, h: 'auto', order: 0, settings: { text: 'Small steps', size: 'large' } });
    fixture.detectChanges();
    const text: HTMLElement = fixture.nativeElement.querySelector('p');
    expect(text.textContent).toContain('Small steps');
    expect(text.classList).toContain('font-semibold');
    expect(text.classList).not.toContain('text-md');
  });

  it('shows normal text by default', () => {
    const fixture = TestBed.createComponent(NoteBlockComponent);
    fixture.componentRef.setInput('block', { id: 'b', pageId: 'p', type: 'note', title: 'Note', collectionId: '', w: 4, h: 'auto', order: 0, settings: { text: 'Small steps', size: 'body' } });
    fixture.detectChanges();
    const text: HTMLElement = fixture.nativeElement.querySelector('p');
    expect(text.classList).toContain('text-md');
    expect(text.classList).not.toContain('font-semibold');
  });
});
