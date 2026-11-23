import { customRange, periodRange, PERIOD_LABELS } from '@tally-lake/core';
import type { PeriodValue } from './PeriodFilter';

/** Date range [from, to) and a human label for a period selection. */
export function resolvePeriod(value: PeriodValue, now = new Date()) {
  if (value.type === 'CUSTOM') {
    const fmt = (d: string) => d.split('-').reverse().join('/');
    return { ...customRange(value.from, value.to), label: `${fmt(value.from)} to ${fmt(value.to)}` };
  }
  return { ...periodRange(value.type, now), label: PERIOD_LABELS[value.type] };
}
