import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MicrosoftSettingsComponent } from './microsoft-settings.component';

describe('MicrosoftSettingsComponent', () => {
  it('offers a separate account connection', async () => {
    const fixture = TestBed.createComponent(MicrosoftSettingsComponent);
    await fixture.componentInstance.microsoft.ready;
    fixture.detectChanges();
    fixture.componentInstance.microsoft.add();
    fixture.detectChanges();
    expect(fixture.componentInstance.microsoft.connections().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Sign in with Microsoft');
  });
});
