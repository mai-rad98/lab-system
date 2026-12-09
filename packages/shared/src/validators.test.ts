import { describe, expect, it } from 'vitest';
import { isValidOmang, normaliseBwPhone, sexFromOmang } from './validators';
import { canTransition } from './enums';
import { round2 } from './money';

describe('Omang', () => {
  it('accepts 9 digits with 1 or 2 in the 5th position', () => {
    expect(isValidOmang('123415678')).toBe(true);
    expect(isValidOmang('123425678')).toBe(true);
  });
  it('rejects wrong length or sex digit', () => {
    expect(isValidOmang('12341567')).toBe(false);
    expect(isValidOmang('123435678')).toBe(false);
    expect(isValidOmang('12341567a')).toBe(false);
  });
  it('derives sex', () => {
    expect(sexFromOmang('123415678')).toBe('M');
    expect(sexFromOmang('123425678')).toBe('F');
    expect(sexFromOmang('bad')).toBeNull();
  });
});

describe('Botswana phone', () => {
  it.each([
    ['71234567', '+26771234567'],
    ['+267 71 234 567', '+26771234567'],
    ['26777957189', '+26777957189'],
    ['0026771234567', '+26771234567'],
    ['3901234', '+2673901234'],
  ])('%s → %s', (input, out) => expect(normaliseBwPhone(input)).toBe(out));

  it.each(['1234', '81234567', '+27821234567', 'abc'])('rejects %s', (input) =>
    expect(normaliseBwPhone(input)).toBeNull(),
  );
});

describe('request status machine', () => {
  it('allows the scanned and electronic paths', () => {
    expect(canTransition('SUBMITTED', 'PENDING_CAPTURE')).toBe(true);
    expect(canTransition('SUBMITTED', 'CAPTURED')).toBe(true);
    expect(canTransition('COLLECTED', 'REJECTED')).toBe(true);
  });
  it('blocks skipping steps', () => {
    expect(canTransition('SUBMITTED', 'REPORTED')).toBe(false);
    expect(canTransition('REPORTED', 'CANCELLED')).toBe(false);
  });
});

describe('money', () => {
  it('rounds to cents', () => {
    expect(round2(12.025)).toBe(12.03);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
});
