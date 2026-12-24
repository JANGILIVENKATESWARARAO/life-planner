import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EmptyStateComponent } from './empty-state.component';

describe('EmptyStateComponent', () => {
  it('shows its message', () => {
    const fixture = TestBed.createComponent(EmptyStateComponent);
    fixture.componentRef.setInput('message', 'Nothing here yet.');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nothing here yet.');
  });
});
