import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { SheetsSettingsComponent } from './sheets-settings.component';

describe('SheetsSettingsComponent', () => {
  beforeEach(() => TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false));

  it('asks for the sheet link when nothing is linked', () => {
    const fixture = TestBed.createComponent(SheetsSettingsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No Google Sheet linked');
    expect(fixture.nativeElement.textContent).toContain('Google Sheet link');
    expect(fixture.componentInstance.link()).toContain('11fnLihUayBPFJf82eKTMjtDDgAIb4R7mDvoBynOmPkg');
  });

  it('shows both choices when the browser and the sheet both changed', () => {
    const sheets = TestBed.inject(GoogleSheetsSyncService);
    sheets.status.set('choose');
    sheets.choice.set({ remote: TestBed.inject(PlannerStore).data()!, remoteRecords: 4, localRecords: 7 });
    const fixture = TestBed.createComponent(SheetsSettingsComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Keep this browser’s planner');
    expect(text).toContain('Use the sheet’s planner');
    expect(text).toContain('7');
  });
});
