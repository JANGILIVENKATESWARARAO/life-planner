import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { GoogleSettingsComponent } from './google-settings.component';

describe('GoogleSettingsComponent', () => {
  it('shows the one-time setup until a client ID is added', async () => {
    const google = TestBed.inject(GoogleCalendarService);
    await google.ready;
    const fixture = TestBed.createComponent(GoogleSettingsComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.headline()).toBe('Google Calendar is not set up');
    expect(fixture.nativeElement.querySelector('details').open).toBe(true);
  });

  it('refuses something that is not a Google client ID', async () => {
    const google = TestBed.inject(GoogleCalendarService);
    await google.ready;
    expect(google.setClientId('not-a-client-id')).toBe(false);
    expect(google.status()).toBe('setup');
    expect(google.setClientId('123-abc.apps.googleusercontent.com')).toBe(true);
    expect(google.status()).toBe('off');
  });

  it('offers to add a Google account once a client ID is saved', async () => {
    const google = TestBed.inject(GoogleCalendarService);
    await google.ready;
    google.setClientId('123-abc.apps.googleusercontent.com');
    const fixture = TestBed.createComponent(GoogleSettingsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Add Google account');
    expect(google.accounts().length).toBe(0);
  });
});
