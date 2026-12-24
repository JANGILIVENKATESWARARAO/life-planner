import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PAGE_ICONS } from '../icon/icon-paths';
import { IconPickerComponent } from './icon-picker.component';

describe('IconPickerComponent', () => {
  it('shows every page icon and marks the chosen one', () => {
    const fixture = TestBed.createComponent(IconPickerComponent);
    fixture.componentRef.setInput('value', 'wallet');
    fixture.detectChanges();
    const radios: HTMLInputElement[] = Array.from(fixture.nativeElement.querySelectorAll('input[type="radio"]'));
    expect(radios.length).toBe(PAGE_ICONS.length);
    expect(radios.find((r) => r.checked)?.value).toBe('wallet');
  });

  it('emits the icon you pick', () => {
    const fixture = TestBed.createComponent(IconPickerComponent);
    fixture.detectChanges();
    let picked = '';
    fixture.componentInstance.valueChange.subscribe((v) => (picked = v));
    const heart: HTMLInputElement = fixture.nativeElement.querySelector('input[value="heart"]');
    heart.click();
    expect(picked).toBe('heart');
  });
});
