import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ExcelSyncService } from '../../core/storage/excel-sync.service';
import { SyncStatusComponent } from './sync-status.component';

describe('SyncStatusComponent', () => {
  it('says where the data is in plain words', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saved in this browser');
    const sync = TestBed.inject(ExcelSyncService);
    sync.fileName.set('life.xlsx');
    sync.status.set('waiting');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Excel has the file open');
  });
});
