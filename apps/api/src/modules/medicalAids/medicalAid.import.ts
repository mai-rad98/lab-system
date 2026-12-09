import { Types, type AnyBulkWriteOperation } from 'mongoose';
import { runAsLab, runAsSystem } from '../../lib/context';
import { parseCsv, type ImportResult, type ImportSkip } from '../../lib/csv';
import { TariffCodeModel } from '../reference/reference.models';
import { MedicalAidModel, MedicalAidPriceModel } from './medicalAid.models';

export interface PriceImportResult extends ImportResult {
  medicalAidsCreated: string[];
}

/**
 * Imports a medical aid price list for one lab.
 * CSV columns: tariff_code, insurance_provider, price, copayment_abs (id is ignored).
 * Unknown providers are created as medical aids (name = code) so the admin can finish setting
 * them up; rows whose tariff code is not in the global tariff list are skipped and reported.
 * Re-importing updates existing prices (idempotent).
 */
export async function importMedicalAidPrices(
  labId: string,
  csv: Buffer | string,
): Promise<PriceImportResult> {
  const rows = parseCsv(csv, ['tariff_code', 'insurance_provider', 'price']);
  const knownTariffs = new Set(await TariffCodeModel.distinct('code'));
  const skipped: ImportSkip[] = [];
  const medicalAidsCreated: string[] = [];

  const aidIds = new Map<string, Types.ObjectId>();
  await runAsLab(labId, async () => {
    for (const aid of await MedicalAidModel.find().select('code').lean())
      aidIds.set(aid.code, aid._id);
    const providers = new Set(
      rows.map((r) => r.insurance_provider?.toUpperCase()).filter(Boolean) as string[],
    );
    for (const code of providers) {
      if (aidIds.has(code)) continue;
      const created = await MedicalAidModel.create({ code, name: code });
      aidIds.set(code, created._id);
      medicalAidsCreated.push(code);
    }
  });

  const labObjectId = new Types.ObjectId(labId);
  const ops: AnyBulkWriteOperation[] = [];
  for (const [i, r] of rows.entries()) {
    const line = i + 2;
    const provider = r.insurance_provider?.toUpperCase();
    const price = Number(r.price);
    const copaymentAbs = r.copayment_abs ? Number(r.copayment_abs) : 0;
    if (!provider || !r.tariff_code) {
      skipped.push({ line, reason: 'Missing tariff_code or insurance_provider' });
      continue;
    }
    if (!Number.isFinite(price) || price < 0) {
      skipped.push({ line, reason: `Invalid price "${r.price}"` });
      continue;
    }
    if (!Number.isFinite(copaymentAbs) || copaymentAbs < 0) {
      skipped.push({ line, reason: `Invalid copayment_abs "${r.copayment_abs}"` });
      continue;
    }
    if (!knownTariffs.has(r.tariff_code)) {
      skipped.push({ line, reason: `Unknown tariff code ${r.tariff_code}` });
      continue;
    }
    const medicalAidId = aidIds.get(provider)!;
    ops.push({
      updateOne: {
        // labId is set explicitly in every filter: this runs in system context because bulkWrite skips tenant hooks.
        filter: { labId: labObjectId, medicalAidId, tariffCode: r.tariff_code },
        update: {
          $set: { price, copaymentAbs },
          $setOnInsert: { labId: labObjectId, medicalAidId, tariffCode: r.tariff_code },
        },
        upsert: true,
      },
    });
  }

  const res = ops.length
    ? await runAsSystem(() => MedicalAidPriceModel.bulkWrite(ops, { ordered: false }))
    : null;
  return {
    total: rows.length,
    inserted: res?.upsertedCount ?? 0,
    updated: res?.modifiedCount ?? 0,
    skipped,
    medicalAidsCreated,
  };
}
