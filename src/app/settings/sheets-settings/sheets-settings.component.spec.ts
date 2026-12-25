import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { SheetsSettingsComponent } from './sheets-settings.component';

describe('SheetsSettingsComponent', () => {
  it('shows client setup without a spreadsheet picker', () => {
    const fixture = TestBed.createComponent(SheetsSettingsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Google Sheets');
    expect(fixture.nativeElement.textContent).toContain('Google OAuth client ID');
    expect(fixture.nativeElement.textContent).not.toContain('Google Sheet link');
  });
  it('shows both choices when both versions changed', () => {
    const store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const sheets = TestBed.inject(GoogleSheetsSyncService);
    sheets.status.set('choose');
    sheets.choice.set({ remote: store.data()!, remoteRecords: 4, localRecords: 7 });
    const fixture = TestBed.createComponent(SheetsSettingsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Replace sheet data with my changes');
    expect(fixture.nativeElement.textContent).toContain('Load the sheet’s version');
  });
});
