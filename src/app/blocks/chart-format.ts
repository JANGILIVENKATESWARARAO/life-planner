import { PALETTES } from '../core/domain/blocks';
import { formatAmount } from '../core/domain/fields';

/** Shows a chart value in its unit: ₹1,499, 45 min, 12. Compact is for axis ticks. */
export function formatValue(value: number, unit: string, currency: string, compact = false): string {
  // A money chart on a Money page, before its eye is clicked.
  if (unit === 'hidden') return '••••';
  if (unit === 'money') return formatAmount(value, 'money', currency, '', compact);
  return formatAmount(value, 'number', currency, unit === 'min' ? 'min' : '', compact);
}

/** The i-th colour of a palette, as a theme token. Palettes have six colours and repeat. */
export function colorAt(palette: string, index: number): string {
  const name = (PALETTES as readonly string[]).includes(palette) ? palette : 'calm';
  return `var(--palette-${name}-${(index % 6) + 1})`;
}
