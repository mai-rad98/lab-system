import { describe, expect, it } from 'vitest';
import { addMonths, isValidIsoDate, todayInBotswana } from './dates';
import {
  generateRoster,
  periodBounds,
  periodIndexFor,
  rotationDepartmentOn,
  type RotationRule,
} from './rotation';

describe('dates', () => {
  it('clamps month ends', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });
  it('validates real dates', () => {
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
  });
  it('uses Botswana time (UTC+2) for today', () => {
    expect(todayInBotswana(new Date('2026-12-09T22:30:00Z'))).toBe('2026-12-10');
    expect(todayInBotswana(new Date('2026-12-09T21:30:00Z'))).toBe('2026-12-09');
  });
});

describe('periods', () => {
  it('weekly', () => {
    expect(periodBounds('weekly', '2026-12-07', 0)).toEqual({
      index: 0,
      startDate: '2026-12-07',
      endDate: '2026-12-13',
    });
    expect(periodBounds('weekly', '2026-12-07', 1).startDate).toBe('2026-12-14');
    expect(periodIndexFor('weekly', '2026-12-07', '2026-12-13')).toBe(0);
    expect(periodIndexFor('weekly', '2026-12-07', '2026-12-14')).toBe(1);
    expect(periodIndexFor('weekly', '2026-12-07', '2026-12-06')).toBe(-1);
  });
  it('monthly from mid-month, crossing a year', () => {
    expect(periodBounds('monthly', '2026-12-15', 0)).toEqual({
      index: 0,
      startDate: '2026-12-15',
      endDate: '2027-01-14',
    });
    expect(periodIndexFor('monthly', '2026-12-15', '2027-01-14')).toBe(0);
    expect(periodIndexFor('monthly', '2026-12-15', '2027-01-15')).toBe(1);
  });
  it('monthly from the 31st has no gaps or overlaps', () => {
    let prevEnd = '';
    for (let i = 0; i < 24; i++) {
      const p = periodBounds('monthly', '2026-01-31', i);
      if (prevEnd) expect(p.startDate > prevEnd).toBe(true);
      expect(periodIndexFor('monthly', '2026-01-31', p.startDate)).toBe(i);
      expect(periodIndexFor('monthly', '2026-01-31', p.endDate)).toBe(i);
      prevEnd = p.endDate;
    }
  });
  it('quarterly', () => {
    expect(periodBounds('quarterly', '2027-01-01', 0)).toEqual({
      index: 0,
      startDate: '2027-01-01',
      endDate: '2027-03-31',
    });
    expect(periodIndexFor('quarterly', '2027-01-01', '2027-04-01')).toBe(1);
    expect(periodIndexFor('quarterly', '2027-01-01', '2027-12-31')).toBe(3);
  });
});

describe('roster', () => {
  const rule: RotationRule = {
    cycle: 'weekly',
    startDate: '2026-12-07',
    scientistIds: ['s1', 's2', 's3'],
    departmentIds: ['haem', 'chem', 'micro'],
  };

  it('moves everyone one department along each period', () => {
    expect(['s1', 's2', 's3'].map((s) => rotationDepartmentOn(rule, s, '2026-12-08'))).toEqual([
      'haem',
      'chem',
      'micro',
    ]);
    expect(['s1', 's2', 's3'].map((s) => rotationDepartmentOn(rule, s, '2026-12-15'))).toEqual([
      'chem',
      'micro',
      'haem',
    ]);
    expect(['s1', 's2', 's3'].map((s) => rotationDepartmentOn(rule, s, '2026-12-22'))).toEqual([
      'micro',
      'haem',
      'chem',
    ]);
    expect(rotationDepartmentOn(rule, 's1', '2026-12-29')).toBe('haem'); // full cycle
  });

  it('shares departments when there are more scientists than departments', () => {
    const r = { ...rule, scientistIds: ['a', 'b', 'c', 'd'], departmentIds: ['x', 'y'] };
    expect(['a', 'b', 'c', 'd'].map((s) => rotationDepartmentOn(r, s, '2026-12-07'))).toEqual([
      'x',
      'y',
      'x',
      'y',
    ]);
  });

  it('generates entries clipped to the range', () => {
    const entries = generateRoster(rule, '2026-12-10', '2026-12-16');
    expect(entries).toHaveLength(6); // 2 periods × 3 scientists
    expect(entries[0]).toEqual({
      scientistId: 's1',
      departmentId: 'haem',
      startDate: '2026-12-10',
      endDate: '2026-12-13',
      periodIndex: 0,
    });
    expect(entries[3]).toEqual({
      scientistId: 's1',
      departmentId: 'chem',
      startDate: '2026-12-14',
      endDate: '2026-12-16',
      periodIndex: 1,
    });
  });

  it('returns nothing before the start or for an empty rule', () => {
    expect(generateRoster(rule, '2026-11-01', '2026-11-30')).toEqual([]);
    expect(generateRoster({ ...rule, departmentIds: [] }, '2026-12-07', '2026-12-31')).toEqual([]);
    expect(rotationDepartmentOn(rule, 'nobody', '2026-12-08')).toBeNull();
  });
});
