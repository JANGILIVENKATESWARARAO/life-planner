import { describe, expect, it } from 'vitest';
import { graphEvent, graphPageUrl, validClientId, validTenant } from './microsoft-calendar';
import { itemsByDay } from '../google/google-calendar';

describe('Microsoft calendar events', () => {
  it('shows a timed event using the browser-local time from Graph', () => {
    const event = graphEvent({ id: 'meeting', subject: 'Planning', start: { dateTime: '2027-01-05T09:30:00.0000000' }, end: { dateTime: '2027-01-05T10:30:00.0000000' } }, 'work')!;
    expect([event.id, event.start, event.end, event.time, event.endTime, event.allDay]).toEqual(['work:meeting', '2027-01-05', '2027-01-05', '09:30', '10:30', false]);
  });
  it('expands multi-day all-day events up to but not including the end date', () => {
    const event = graphEvent({ id: 'leave', subject: 'Leave', isAllDay: true, start: { dateTime: '2027-01-08T00:00:00.0000000' }, end: { dateTime: '2027-01-11T00:00:00.0000000' } }, 'work')!;
    expect([...itemsByDay([event], '2027-01-01', '2027-01-31').keys()]).toEqual(['2027-01-08', '2027-01-09', '2027-01-10']);
  });
  it('treats midnight as the exclusive end for timed events and excludes cancellations', () => {
    const raw = { id: 'm', start: { dateTime: '2027-01-05T23:00:00' }, end: { dateTime: '2027-01-06T00:00:00' } };
    expect(graphEvent(raw, 'work')!.end).toBe('2027-01-05');
    expect(graphEvent({ ...raw, isCancelled: true }, 'work')).toBeNull();
    expect(graphEvent({ ...raw, start: { dateTime: 'invalid' } }, 'work')).toBeNull();
  });
  it('validates app, tenant, and pagination URLs', () => {
    expect(validClientId('00000000-0000-0000-0000-000000000000')).toBe(true);
    expect(validClientId('not-a-guid')).toBe(false);
    expect(validTenant('organizations')).toBe(true);
    expect(validTenant('work.onmicrosoft.com')).toBe(true);
    expect(validTenant('evil.example/anything')).toBe(false);
    expect(graphPageUrl('https://graph.microsoft.com/v1.0/me/calendar/calendarView?x=1')).toBe('https://graph.microsoft.com/v1.0/me/calendar/calendarView?x=1');
    expect(() => graphPageUrl('https://graph.microsoft.com.evil.test/v1.0/me')).toThrow();
  });
});
