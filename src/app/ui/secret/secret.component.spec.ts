import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MoneyMask } from '../../shared/money-mask.service';
import { SecretComponent } from './secret.component';

describe('SecretComponent', () => {
  it('follows the shared visibility setting without an individual button', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    mask.revealed.set(false);
    const fixture = TestBed.createComponent(SecretComponent);
    fixture.componentRef.setInput('text', '₹2,450');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('2,450');
    expect(element.querySelector('button')).toBeNull();
    mask.revealed.set(true);
    fixture.detectChanges();
    expect(element.textContent).toContain('₹2,450');
    mask.revealed.set(false);
    fixture.detectChanges();
    expect(element.textContent).not.toContain('2,450');
  });
});
