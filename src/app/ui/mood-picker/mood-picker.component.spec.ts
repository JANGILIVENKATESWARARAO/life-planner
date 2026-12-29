import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MoodPickerComponent } from './mood-picker.component';

describe('MoodPickerComponent', () => {
  it('shows the five Today moods and emits the selected value', () => {
    const fixture = TestBed.createComponent(MoodPickerComponent);
    fixture.componentRef.setInput('value', 'Good');
    const change = vi.fn();
    fixture.componentInstance.valueChange.subscribe(change);
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button[role="radio"]')] as HTMLButtonElement[];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Hard', 'Low', 'Okay', 'Good', 'Great']);
    expect(buttons[3].getAttribute('aria-checked')).toBe('true');
    buttons[4].click();
    expect(change).toHaveBeenCalledWith('Great');
  });
});
