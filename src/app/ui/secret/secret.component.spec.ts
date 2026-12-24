import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SecretComponent } from './secret.component';

describe('SecretComponent', () => {
  it('hides the value until its eye is clicked, then hides it again', () => {
    const fixture = TestBed.createComponent(SecretComponent);
    fixture.componentRef.setInput('text', '₹2,450');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('2,450');
    const eye = element.querySelector('button')!;
    expect(eye.getAttribute('aria-label')).toBe('Show amount');
    eye.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('₹2,450');
    eye.click();
    fixture.detectChanges();
    expect(element.textContent).not.toContain('2,450');
  });

  it('does not open the row it sits in', () => {
    const fixture = TestBed.createComponent(SecretComponent);
    fixture.componentRef.setInput('text', '₹1');
    fixture.detectChanges();
    let opened = 0;
    fixture.nativeElement.addEventListener('click', () => opened++);
    fixture.nativeElement.querySelector('button').click();
    expect(opened).toBe(0);
  });
});
