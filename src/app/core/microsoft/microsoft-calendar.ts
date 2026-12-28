import { addDays } from '../domain/dates';
import { GoogleItem } from '../google/google-calendar';
import { Tone } from '../domain/model';

/** Non-secret browser settings for one independently signed-in account. */
export interface MicrosoftConnection {
  id: string;
  label: string;
  clientId: string;
  tenant: string;
  tone: Tone;
  enabled: boolean;
  homeAccountId: string;
  localAccountId: string;
  accountTenant: string;
  username: string;
}

/** The part of an account saved on the server, so it follows you to every device. No sign-in data. */
export type SavedMicrosoftConnection = Pick<MicrosoftConnection, 'id' | 'label' | 'clientId' | 'tenant' | 'tone' | 'enabled'>;

export const savedConnection = (row: MicrosoftConnection): SavedMicrosoftConnection => ({
  id: row.id, label: row.label, clientId: row.clientId, tenant: row.tenant, tone: row.tone, enabled: row.enabled,
});

export interface GraphEvent {
  id?: string;
  subject?: string;
  isCancelled?: boolean;
  isAllDay?: boolean;
  start?: { dateTime?: string; timeZone?: string };
  end?: { dateTime?: string; timeZone?: string };
  webLink?: string;
  location?: { displayName?: string };
}

/** Graph is requested in the browser's timezone; all-day end is exclusive. */
export function graphEvent(raw: GraphEvent, connectionId: string): GoogleItem | null {
  if (!raw.id || raw.isCancelled || !raw.start?.dateTime || !raw.end?.dateTime) return null;
  const startText = raw.start.dateTime;
  const endText = raw.end.dateTime;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(startText) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(endText)) return null;
  const start = startText.slice(0, 10);
  const endDay = endText.slice(0, 10);
  const time = startText.slice(11, 16);
  const endTime = endText.slice(11, 16);
  let end = endDay;
  if (endDay > start && endTime === '00:00') end = addDays(endDay, -1);
  if (end < start) end = start;
  return {
    id: `${connectionId}:${raw.id}`, kind: 'event', sourceId: connectionId,
    title: raw.subject?.trim() || '(No title)', start, end,
    time: raw.isAllDay ? '' : time, endTime: raw.isAllDay ? '' : endTime,
    allDay: Boolean(raw.isAllDay), done: false, link: raw.webLink || '',
    location: raw.location?.displayName?.trim() || '',
  };
}

/** Only allow Graph next-page URLs, never attach a token to another host. */
export function graphPageUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'graph.microsoft.com' || url.port || url.username || url.password || !url.pathname.startsWith('/v1.0/')) {
    throw new Error('Microsoft returned an unexpected page link.');
  }
  return url.href;
}

export const validClientId = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const validTenant = (value: string): boolean => /^(organizations|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)$/i.test(value);
