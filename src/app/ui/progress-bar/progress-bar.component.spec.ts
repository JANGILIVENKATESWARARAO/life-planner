import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ProgressBarComponent } from './progress-bar.component';

describe('ProgressBarComponent', () => {
  it('stops at 100 and flags going over', () => {
    const fixture = TestBed.createComponent(ProgressBarComponent);
    fixture.componentRef.setInput('value', 130);
    fixture.detectChanges();
    expect(fixture.componentInstance.width()).toBe(100);
    expect(fixture.nativeElement.querySelector('.bg-danger')).not.toBeNull();
  });
});
