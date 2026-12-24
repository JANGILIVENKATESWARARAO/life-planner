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

  it('lists the visible pages in order and adds a new page', () => {
    const fixture = TestBed.createComponent(SideNavComponent);
    fixture.detectChanges();
    const labels = [...fixture.nativeElement.querySelectorAll('ul a > span')].map((e: Element) => e.textContent?.trim());
    expect(labels).toEqual(['Today', 'Calendar', 'Vision Board', 'Money', 'Fitness']);
    fixture.componentInstance.newPage();
    expect(TestBed.inject(PlannerStore).pages().length).toBe(6);
  });
});
