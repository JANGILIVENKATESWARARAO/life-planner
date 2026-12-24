import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { SettingsPageComponent } from './settings-page.component';

describe('SettingsPageComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('opens the section named in the address and adds a template page', () => {
    const fixture = TestBed.createComponent(SettingsPageComponent);
    fixture.componentRef.setInput('section', 'templates');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('article').length).toBe(4);
    fixture.componentInstance.addTemplate('reading');
    expect(store.pages().at(-1)!.title).toBe('Reading');
  });

  it('keeps fixed pages from being deleted', () => {
    const fixture = TestBed.createComponent(SettingsPageComponent);
    fixture.componentRef.setInput('section', 'pages');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[title="Always kept"]').length).toBe(3);
  });
});
