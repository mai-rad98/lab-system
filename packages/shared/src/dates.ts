/**
 * Calendar dates are handled as 'YYYY-MM-DD' strings (no time, no timezone) so that
 * rotations and assignments never shift by a day. Comparison is plain string comparison.
 */
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const LAB_TIMEZONE = 'Africa/Gaborone';

/** Today's date in Botswana as YYYY-MM-DD. */
export function todayInBotswana(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LAB_TIMEZONE }).format(now);
}

function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isValidIsoDate(date: string): boolean {
  if (!ISO_DATE.test(date)) return false;
  return fromUtc(toUtc(date)) === date;
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

/** Adds calendar months, clamping to the last day of the month (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const d = toUtc(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return fromUtc(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

export function maxDate(a: string, b: string): string {
  return a > b ? a : b;
}

export function minDate(a: string, b: string): string {
  return a < b ? a : b;
}
