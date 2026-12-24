import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LayoutService } from './layout.service';

describe('LayoutService', () => {
  beforeEach(() => localStorage.clear());

  it('remembers a collapsed menu', () => {
    const layout = TestBed.inject(LayoutService);
    expect(layout.navCollapsed()).toBe(false);
    layout.toggleNav();
    expect(layout.navCollapsed()).toBe(true);
    expect(localStorage.getItem('life-planner-nav-collapsed')).toBe('1');
  });
});
