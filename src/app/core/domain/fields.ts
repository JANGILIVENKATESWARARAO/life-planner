import { compactNumber } from './chart-engine';
import { formatDate, formatTime12, pad, toIsoDate } from './dates';
import { CellValue, Field, FieldType } from './model';

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Text', number: 'Number', money: 'Money', date: 'Date', time: 'Time',
  checkbox: 'Checkbox', select: 'Choice', rating: 'Rating (1 to 5)', url: 'Link or image', richtext: 'Rich text (notebook)',
};

const LOCALES: Record<string, string> = { INR: 'en-IN', USD: 'en-US', EUR: 'en-IE', GBP: 'en-GB' };
const moneyFormats = new Map<string, Intl.NumberFormat>();

export function formatMoney(value: number, currency: string, compact = false): string {
  const code = currency || 'INR';
  const key = `${code}|${compact}`;
  try {
    let format = moneyFormats.get(key);
    if (!format) {
      format = new Intl.NumberFormat(LOCALES[code] ?? 'en-US', compact
        ? { style: 'currency', currency: code, notation: 'compact', maximumFractionDigits: 1 }
        : { style: 'currency', currency: code, maximumFractionDigits: 0 });
      moneyFormats.set(key, format);
    }
    return format.format(value);
  } catch {
    return `${code} ${Math.round(value)}`;
  }
}

/** A number in its unit: money, or a plain number with an optional suffix like "min". */
export function formatAmount(value: number, unit: 'money' | 'number', currency: string, suffix = '', compact = false): string {
  if (unit === 'money') return formatMoney(value, currency, compact);
  const text = compact ? compactNumber(value) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
  return suffix ? `${text} ${suffix}` : text;
}

/** How a cell reads on screen. */
export function formatCell(value: CellValue | undefined, field: Field, currency: string): string {
  if (value === undefined || value === '') return '';
  switch (field.type) {
    case 'money': return formatMoney(Number(value) || 0, currency);
    case 'number': return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value) || 0);
    case 'date': return formatDate(String(value), { month: 'short', day: 'numeric', year: 'numeric' });
    case 'time': return formatTime12(String(value));
    case 'checkbox': return value ? 'Yes' : 'No';
    case 'rating': return Number(value) > 0 ? '★'.repeat(Math.min(5, Number(value))) : '';
    case 'richtext': {
      const text = richTextToPlain(String(value));
      return text.length > 160 ? `${text.slice(0, 157)}…` : text;
    }
    default: return String(value);
  }
}

/**
 * Notebook pages are stored as HTML. This turns them into plain text for tables, previews and search.
 * The result is only ever shown as text, never as HTML.
 */
export function richTextToPlain(html: string): string {
  return html
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote|\/pre|hr)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Excel stores dates as days since 1899-12-30. */
export function excelSerialToIso(serial: number): string {
  const date = new Date(Math.round((Math.floor(serial) - 25569) * 86400000));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Turns anything a person typed (in the app or in Excel) into the field's value.
 * Accepts Excel dates and times, "₹1,499", "yes", "3:00 PM" and so on.
 */
export function readValue(raw: unknown, type: FieldType, options: readonly string[] = []): CellValue {
  if (raw === null || raw === undefined || raw === '') {
    return type === 'checkbox' ? false : type === 'number' || type === 'money' || type === 'rating' ? 0 : '';
  }
  switch (type) {
    case 'number':
    case 'money': {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
      const n = Number(String(raw).replace(/[^0-9.\-]/g, ''));
      return Number.isFinite(n) ? n : 0;
    }
    case 'rating': {
      const n = typeof raw === 'number' ? raw : String(raw).includes('★') ? String(raw).split('★').length - 1 : Number(raw);
      return Math.max(0, Math.min(5, Math.round(Number.isFinite(n) ? n : 0)));
    }
    case 'checkbox':
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'number') return raw !== 0;
      return /^(true|yes|y|1|x|done|✓|paid)$/i.test(String(raw).trim());
    case 'date': {
      if (raw instanceof Date) return toIsoDate(raw);
      if (typeof raw === 'number') return excelSerialToIso(raw);
      const text = String(raw).trim();
      const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
      if (iso) return `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
      const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text);
      if (dmy) return `${dmy[3]}-${pad(dmy[2])}-${pad(dmy[1])}`;
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? '' : toIsoDate(parsed);
    }
    case 'time': {
      if (typeof raw === 'number') {
        const minutes = Math.round((raw % 1) * 1440) % 1440;
        return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
      }
      const m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)?$/i.exec(String(raw).trim());
      if (!m) return '';
      let h = Number(m[1]);
      const suffix = m[3]?.toLowerCase();
      if (suffix === 'pm' && h < 12) h += 12;
      if (suffix === 'am' && h === 12) h = 0;
      return h > 23 ? '' : `${pad(h)}:${m[2] ?? '00'}`;
    }
    case 'select': {
      const text = String(raw).trim();
      return options.find((o) => o.toLowerCase() === text.toLowerCase()) ?? text;
    }
    default:
      return String(raw).trim();
  }
}

/** Header text compared without case, spaces or punctuation. */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}
