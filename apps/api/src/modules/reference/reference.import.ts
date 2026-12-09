import { parseCsv, type ImportResult, type ImportSkip } from '../../lib/csv';
import { Icd10CodeModel, TariffCodeModel } from './reference.models';

/** CSV columns: id, code, description, is_billable */
export async function importIcd10(csv: Buffer | string): Promise<ImportResult> {
  const rows = parseCsv(csv, ['code', 'description']);
  const skipped: ImportSkip[] = [];
  const ops = [];
  for (const [i, r] of rows.entries()) {
    const code = r.code?.toUpperCase();
    if (!code || !r.description) {
      skipped.push({ line: i + 2, reason: 'Missing code or description' });
      continue;
    }
    ops.push({
      updateOne: {
        filter: { code },
        update: {
          $set: {
            code,
            description: r.description,
            isBillable: !/^(false|0|no)$/i.test(r.is_billable ?? 'true'),
          },
        },
        upsert: true,
      },
    });
  }
  const res = ops.length ? await Icd10CodeModel.bulkWrite(ops, { ordered: false }) : null;
  return {
    total: rows.length,
    inserted: res?.upsertedCount ?? 0,
    updated: res?.modifiedCount ?? 0,
    skipped,
  };
}

/** CSV columns: id, code, description, base_price */
export async function importTariffs(csv: Buffer | string): Promise<ImportResult> {
  const rows = parseCsv(csv, ['code', 'description', 'base_price']);
  const skipped: ImportSkip[] = [];
  const ops = [];
  for (const [i, r] of rows.entries()) {
    const basePrice = Number(r.base_price);
    if (!r.code || !r.description || !Number.isFinite(basePrice) || basePrice < 0) {
      skipped.push({ line: i + 2, reason: 'Missing code/description or invalid base_price' });
      continue;
    }
    ops.push({
      updateOne: {
        filter: { code: r.code },
        update: { $set: { code: r.code, description: r.description, basePrice } },
        upsert: true,
      },
    });
  }
  const res = ops.length ? await TariffCodeModel.bulkWrite(ops, { ordered: false }) : null;
  return {
    total: rows.length,
    inserted: res?.upsertedCount ?? 0,
    updated: res?.modifiedCount ?? 0,
    skipped,
  };
}
