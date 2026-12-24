import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { IconComponent } from './icon.component';

describe('IconComponent', () => {
  it('draws the paths of the named icon and falls back to "list"', () => {
    const fixture = TestBed.createComponent(IconComponent);
    fixture.componentRef.setInput('name', 'check');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('path').length).toBe(1);
    fixture.componentRef.setInput('name', 'does-not-exist');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('path').length).toBe(6);
  });
});
