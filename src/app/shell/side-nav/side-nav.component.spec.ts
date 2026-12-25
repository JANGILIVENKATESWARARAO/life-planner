import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { SideNavComponent } from './side-nav.component';

describe('SideNavComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('lists the visible pages in order and asks for a new page', () => {
    const fixture = TestBed.createComponent(SideNavComponent);
    fixture.detectChanges();
    const labels = [...fixture.nativeElement.querySelectorAll('ul a > span')].map((e: Element) => e.textContent?.trim());
    expect(labels).toEqual(['Today', 'Insights', 'Productivity', 'Calendar', 'Vision Board', 'Notebook', 'Assistant', 'Diary', 'Hydraa', 'Money', 'Fitness']);
    let asked = 0;
    fixture.componentInstance.newPage.subscribe(() => asked++);
    (fixture.nativeElement.querySelector('ul + button') as HTMLButtonElement).click();
    expect(asked).toBe(1);
  });

  it('collapses to icons and remembers it', () => {
    localStorage.clear();
    const fixture = TestBed.createComponent(SideNavComponent);
    fixture.detectChanges();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('button[aria-label="Collapse menu"]');
    toggle.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.hasAttribute('data-collapsed')).toBe(true);
    expect(fixture.nativeElement.querySelector('button[aria-label="Expand menu"]')).toBeTruthy();
    expect(localStorage.getItem('life-planner-nav-collapsed')).toBe('1');
    (fixture.nativeElement.querySelector('button[aria-label="Expand menu"]') as HTMLButtonElement).click();
  });
});
