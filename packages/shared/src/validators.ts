/**
 * Botswana Omang (national ID): 9 digits. The 5th digit encodes sex: 1 = male, 2 = female.
 */
export function isValidOmang(value: string): boolean {
  return /^\d{4}[12]\d{4}$/.test(value.trim());
}

export function sexFromOmang(value: string): 'M' | 'F' | null {
  if (!isValidOmang(value)) return null;
  return value.trim()[4] === '1' ? 'M' : 'F';
}

/**
 * Normalises a Botswana phone number to E.164 (+267XXXXXXXX).
 * Accepts "71234567", "+267 71 234 567", "26771234567", "0026771234567".
 * Mobile numbers are 8 digits starting with 7; landlines are 7 digits.
 * Returns null when the number is not a valid Botswana number.
 */
export function normaliseBwPhone(value: string): string | null {
  let digits = value.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('267') && digits.length > 8) digits = digits.slice(3);
  if (!/^\d+$/.test(digits)) return null;
  const isMobile = /^7\d{7}$/.test(digits);
  const isLandline = /^[2-6]\d{6}$/.test(digits);
  return isMobile || isLandline ? `+267${digits}` : null;
}

export function isValidBwPhone(value: string): boolean {
  return normaliseBwPhone(value) !== null;
}
