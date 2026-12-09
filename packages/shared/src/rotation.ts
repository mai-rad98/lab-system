import { addDays, addMonths, daysBetween, maxDate, minDate } from './dates';

export const ROTATION_CYCLES = ['weekly', 'monthly', 'quarterly'] as const;
export type RotationCycle = (typeof ROTATION_CYCLES)[number];

export const CYCLE_LABELS: Record<RotationCycle, string> = {
  weekly: 'Every week',
  monthly: 'Every month',
  quarterly: 'Every 3 months',
};

export interface RotationRule {
  cycle: RotationCycle;
  /** First day of period 0 (YYYY-MM-DD). */
  startDate: string;
  /** Scientists in rotation order. */
  scientistIds: string[];
  /** Departments in rotation order. */
  departmentIds: string[];
}

export interface Period {
  index: number;
  startDate: string;
  /** Inclusive. */
  endDate: string;
}

const MONTHS: Record<Exclude<RotationCycle, 'weekly'>, number> = { monthly: 1, quarterly: 3 };

/** Bounds of the n-th period (n ≥ 0). Monthly/quarterly periods follow calendar months from the start date. */
export function periodBounds(cycle: RotationCycle, startDate: string, index: number): Period {
  if (cycle === 'weekly') {
    const s = addDays(startDate, index * 7);
    return { index, startDate: s, endDate: addDays(s, 6) };
  }
  const step = MONTHS[cycle];
  const s = addMonths(startDate, index * step);
  return { index, startDate: s, endDate: addDays(addMonths(startDate, (index + 1) * step), -1) };
}

/** Index of the period containing `date`, or -1 if the date is before the rotation starts. */
export function periodIndexFor(cycle: RotationCycle, startDate: string, date: string): number {
  if (date < startDate) return -1;
  if (cycle === 'weekly') return Math.floor(daysBetween(startDate, date) / 7);
  const step = MONTHS[cycle];
  // Estimate from the month difference, then correct for day-of-month clamping.
  const [sy, sm] = startDate.split('-').map(Number) as [number, number];
  const [dy, dm] = date.split('-').map(Number) as [number, number];
  let i = Math.max(0, Math.floor(((dy - sy) * 12 + (dm - sm)) / step));
  while (i > 0 && periodBounds(cycle, startDate, i).startDate > date) i--;
  while (periodBounds(cycle, startDate, i).endDate < date) i++;
  return i;
}

/**
 * Department for one scientist in one period. Each period, everyone moves one department
 * along the list; with more scientists than departments, several share a department.
 */
export function departmentFor(
  rule: RotationRule,
  scientistIndex: number,
  periodIndex: number,
): string {
  const n = rule.departmentIds.length;
  return rule.departmentIds[(((scientistIndex + periodIndex) % n) + n) % n]!;
}

export interface RosterEntry {
  scientistId: string;
  departmentId: string;
  startDate: string;
  endDate: string;
  periodIndex: number;
}

/** All rotation entries overlapping [from, to] (inclusive), clipped to that range. */
export function generateRoster(rule: RotationRule, from: string, to: string): RosterEntry[] {
  if (!rule.scientistIds.length || !rule.departmentIds.length || to < rule.startDate || from > to)
    return [];
  const entries: RosterEntry[] = [];
  let i = Math.max(0, periodIndexFor(rule.cycle, rule.startDate, maxDate(from, rule.startDate)));
  for (;;) {
    const p = periodBounds(rule.cycle, rule.startDate, i);
    if (p.startDate > to) break;
    rule.scientistIds.forEach((scientistId, j) => {
      entries.push({
        scientistId,
        departmentId: departmentFor(rule, j, i),
        startDate: maxDate(p.startDate, from),
        endDate: minDate(p.endDate, to),
        periodIndex: i,
      });
    });
    i++;
  }
  return entries;
}

/** Department a scientist is rostered to on a date, or null if not on this rotation then. */
export function rotationDepartmentOn(
  rule: RotationRule,
  scientistId: string,
  date: string,
): string | null {
  const j = rule.scientistIds.indexOf(scientistId);
  if (j < 0 || !rule.departmentIds.length) return null;
  const i = periodIndexFor(rule.cycle, rule.startDate, date);
  return i < 0 ? null : departmentFor(rule, j, i);
}
