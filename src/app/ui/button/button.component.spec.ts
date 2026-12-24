import { describe, expect, it } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ButtonComponent } from './button.component';

@Component({ selector: 'app-host', imports: [ButtonComponent], template: '<button ui-button variant="primary" size="sm">Save</button>' })
class HostComponent {}

describe('ButtonComponent', () => {
  it('marks the variant and size for styling', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(button.dataset['variant']).toBe('primary');
    expect(button.dataset['size']).toBe('sm');
    expect(button.textContent?.trim()).toBe('Save');
  });
});
