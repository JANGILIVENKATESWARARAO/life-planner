import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { SyncStatusComponent } from './sync-status.component';

describe('SyncStatusComponent', () => {
  it('shows Google Sheets for users and guest demo for guests', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SyncStatusComponent);
    const sheets = TestBed.inject(GoogleSheetsSyncService);
    const store = TestBed.inject(PlannerStore);
    store.beginSession('owner');
    sheets.status.set('saved');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saved to Google Sheets');
    store.beginSession('guest');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Guest demo');
    expect(fixture.nativeElement.textContent).not.toContain('Google Sheets');
  });
});
