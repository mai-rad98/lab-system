/** Round to 2 decimal places using integer cents to avoid float drift. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatBWP(n: number): string {
  return `BWP${round2(n).toFixed(2)}`;
}
