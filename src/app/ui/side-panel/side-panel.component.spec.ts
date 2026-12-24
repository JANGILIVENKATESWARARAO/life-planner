import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SidePanelComponent } from './side-panel.component';

describe('SidePanelComponent', () => {
  it('closes on Escape and from the close button', () => {
    const fixture = TestBed.createComponent(SidePanelComponent);
    fixture.componentRef.setInput('heading', 'Block settings');
    fixture.detectChanges();
    let count = 0;
    fixture.componentInstance.closed.subscribe(() => count++);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.nativeElement.querySelector('button[aria-label="Close"]').click();
    expect(count).toBe(2);
  });
});
