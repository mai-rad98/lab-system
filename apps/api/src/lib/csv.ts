import { parse } from 'csv-parse/sync';
import { badRequest } from './errors';

/** Parses a CSV with a header row into objects. Handles quoted fields containing commas/newlines. */
export function parseCsv(
  input: Buffer | string,
  requiredColumns: string[],
): Record<string, string>[] {
  let rows: Record<string, string>[];
  try {
    rows = parse(input, { columns: true, skip_empty_lines: true, trim: true, bom: true });
  } catch (err) {
    throw badRequest(`Could not read CSV: ${(err as Error).message}`);
  }
  const header = rows[0] ? Object.keys(rows[0]) : [];
  const missing = requiredColumns.filter((c) => !header.includes(c));
  if (rows.length && missing.length)
    throw badRequest(`CSV is missing columns: ${missing.join(', ')}`);
  return rows;
}

export interface ImportSkip {
  /** Line number in the file as seen in a spreadsheet (the header is line 1). */
  line: number;
  reason: string;
}

export interface ImportResult {
  total: number;
  inserted: number;
  updated: number;
  skipped: ImportSkip[];
}
