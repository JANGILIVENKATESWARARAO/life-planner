import { describe, expect, it } from 'vitest';
import { calendarRows, cleanSettings, eventItem, itemsByDay, monthWindow, taskItem, timeLabel } from './google-calendar';

describe('Google Calendar items', () => {
  it('treats the end date of an all-day event as the day after', () => {
    const trip = eventItem({ id: 'a', summary: 'Goa trip', start: { date: '2027-01-08' }, end: { date: '2027-01-11' } }, 'primary')!;
    expect([trip.start, trip.end, trip.allDay]).toEqual(['2027-01-08', '2027-01-10', true]);
    const days = itemsByDay([trip], '2027-01-01', '2027-01-31');
    expect([...days.keys()]).toEqual(['2027-01-08', '2027-01-09', '2027-01-10']);
  });

  it('reads timed events in local time and skips cancelled ones', () => {
    const start = new Date(2027, 0, 5, 9, 30);
    const end = new Date(2027, 0, 5, 10, 15);
    const standup = eventItem({ id: 'b', summary: 'Standup', start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }, 'work')!;
    expect([standup.start, standup.time, standup.endTime]).toEqual(['2027-01-05', '09:30', '10:15']);
    expect(timeLabel(standup, '2027-01-05')).toBe('09:30 – 10:15');
    expect(eventItem({ id: 'c', status: 'cancelled', start: { date: '2027-01-05' } }, 'work')).toBeNull();
  });

  it('keeps only the date of a Google task', () => {
    const task = taskItem({ id: 't', title: 'Pay rent', due: '2027-01-01T00:00:00.000Z', status: 'completed' }, 'list')!;
    expect([task.start, task.done, timeLabel(task, '2027-01-01')]).toEqual(['2027-01-01', true, 'Due']);
    expect(taskItem({ id: 'u', title: 'No date' }, 'list')).toBeNull();
  });

  it('keeps your colours when the calendar list is read again', () => {
    const first = calendarRows([{ id: 'me', summary: 'Me', primary: true }, { id: 'h', summary: 'Holidays' }], []);
    expect(first.map((c) => c.on)).toEqual([true, false]);
    const again = calendarRows([{ id: 'h', summary: 'Holidays' }, { id: 'me', summary: 'Me', primary: true }], [{ ...first[0], tone: 'rose' }, { ...first[1], on: true }]);
    expect(again.map((c) => [c.id, c.tone, c.on])).toEqual([['me', 'rose', true], ['h', first[1].tone, true]]);
  });

  it('asks Google for the six weeks on screen', () => {
    const range = monthWindow('2027-01');
    expect([range.from, range.to, range.dueMax]).toEqual(['2026-12-28', '2027-02-07', '2027-02-08T00:00:00.000Z']);
  });

  it('cleans saved settings', () => {
    expect(cleanSettings({ clientId: ' x ', accounts: [{ id: 'g-a', email: 'me@gmail.com', taskTone: 'neon', calendars: [{ id: 'a', tone: 'red' }] }, { id: 'g-a' }, { id: 'bad id!' }] })).toEqual({
      clientId: 'x',
      accounts: [{ id: 'g-a', email: 'me@gmail.com', calendars: [{ id: 'a', name: 'a', primary: false, tone: 'blue', on: false }], tasks: true, taskTone: 'plum', wanted: false }],
    });
  });

  it('turns the old single Google account into the first of many', () => {
    const old = { clientId: 'x', wanted: true, tasks: false, taskTone: 'rose', calendars: [{ id: 'me@gmail.com', name: 'Me', primary: true, tone: 'teal', on: true }] };
    expect(cleanSettings(old)).toEqual({
      clientId: 'x',
      accounts: [{ id: 'g-1', email: 'me@gmail.com', calendars: [{ id: 'me@gmail.com', name: 'Me', primary: true, tone: 'teal', on: true }], tasks: false, taskTone: 'rose', wanted: true }],
    });
    expect(cleanSettings({ clientId: 'x', calendars: [], wanted: false })).toEqual({ clientId: 'x', accounts: [] });
  });
});
