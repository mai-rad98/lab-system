import { Router } from 'express';
import { z } from 'zod';
import {
  medicalAidSchema,
  pagination,
  priceSchema,
  type MedicalAidInput,
  type PriceInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { csvUpload } from '../../middleware/upload';
import { validateBody } from '../../middleware/validate';
import { badRequest, notFound } from '../../lib/errors';
import { escapeRegex, labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { TariffCodeModel } from '../reference/reference.models';
import { importMedicalAidPrices } from './medicalAid.import';
import { MedicalAidModel, MedicalAidPriceModel } from './medicalAid.models';

export const medicalAidsRouter = Router();
medicalAidsRouter.use(authenticate, requireRole('LAB_ADMIN', 'SCIENTIST'));
const adminOnly = requireRole('LAB_ADMIN');

async function findAid(id: unknown) {
  const aid = await MedicalAidModel.findById(String(id));
  if (!aid) throw notFound('Medical aid not found');
  return aid;
}

/** Medical aids with the number of tariffs priced for each. */
medicalAidsRouter.get('/', async (_req, res) => {
  const [aids, counts] = await Promise.all([
    MedicalAidModel.find().sort({ code: 1 }).lean(),
    MedicalAidPriceModel.aggregate<{ _id: unknown; n: number }>([
      { $group: { _id: '$medicalAidId', n: { $sum: 1 } } },
    ]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: aids.map((a) => ({ ...a, priceCount: byId.get(String(a._id)) ?? 0 })) });
});

medicalAidsRouter.post('/', adminOnly, validateBody(medicalAidSchema), async (req, res) => {
  const aid = await MedicalAidModel.create(req.body as MedicalAidInput);
  await audit({
    action: 'medicalAid.created',
    entity: 'MedicalAid',
    entityId: aid._id,
    after: aid,
  });
  res.status(201).json({ medicalAid: aid });
});

medicalAidsRouter.put('/:id', adminOnly, validateBody(medicalAidSchema), async (req, res) => {
  const aid = await findAid(req.params.id);
  const before = aid.toObject();
  aid.set(req.body as MedicalAidInput);
  if (!aid.claimsEmail) aid.claimsEmail = undefined;
  await aid.save();
  await audit({
    action: 'medicalAid.updated',
    entity: 'MedicalAid',
    entityId: aid._id,
    before,
    after: aid,
  });
  res.json({ medicalAid: aid });
});

const pricesQuery = pagination.extend({ q: z.string().trim().max(100).optional() });

/** One scheme's price list, with tariff descriptions and base prices. Searchable by code or description. */
medicalAidsRouter.get('/:id/prices', async (req, res) => {
  const aid = await findAid(req.params.id);
  const q = pricesQuery.parse(req.query);
  const filter: Record<string, unknown> = { medicalAidId: aid._id };
  if (q.q) {
    const re = escapeRegex(q.q);
    const codes = await TariffCodeModel.find({
      $or: [
        { code: { $regex: `^${re}`, $options: 'i' } },
        { description: { $regex: re, $options: 'i' } },
      ],
    }).distinct('code');
    filter.tariffCode = { $in: codes };
  }
  const [prices, total] = await Promise.all([
    MedicalAidPriceModel.find(filter)
      .sort({ tariffCode: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    MedicalAidPriceModel.countDocuments(filter),
  ]);
  const tariffs = await TariffCodeModel.find({
    code: { $in: prices.map((p) => p.tariffCode) },
  }).lean();
  const byCode = new Map(tariffs.map((t) => [t.code, t]));
  res.json({
    items: prices.map((p) => ({
      tariffCode: p.tariffCode,
      description: byCode.get(p.tariffCode)?.description ?? '',
      basePrice: byCode.get(p.tariffCode)?.basePrice ?? null,
      price: p.price,
      copaymentAbs: p.copaymentAbs,
    })),
    total,
    page: q.page,
    limit: q.limit,
  });
});

/** Add or change the price of one tariff for this scheme. */
medicalAidsRouter.put(
  '/:id/prices/:tariffCode',
  adminOnly,
  validateBody(priceSchema),
  async (req, res) => {
    const aid = await findAid(req.params.id);
    const tariffCode = String(req.params.tariffCode);
    if (!(await TariffCodeModel.exists({ code: tariffCode })))
      throw badRequest(`Unknown tariff code ${tariffCode}`);
    const input = req.body as PriceInput;
    const before = await MedicalAidPriceModel.findOne({ medicalAidId: aid._id, tariffCode }).lean();
    const price = await MedicalAidPriceModel.findOneAndUpdate(
      { medicalAidId: aid._id, tariffCode },
      { $set: input },
      { upsert: true, new: true, runValidators: true },
    );
    await audit({
      action: before ? 'price.updated' : 'price.created',
      entity: 'MedicalAidPrice',
      entityId: price?._id,
      before,
      after: price,
      meta: { medicalAid: aid.code, tariffCode },
    });
    res.json({ price });
  },
);

medicalAidsRouter.delete('/:id/prices/:tariffCode', adminOnly, async (req, res) => {
  const aid = await findAid(req.params.id);
  const price = await MedicalAidPriceModel.findOneAndDelete({
    medicalAidId: aid._id,
    tariffCode: req.params.tariffCode,
  });
  if (!price) throw notFound('Price not found');
  await audit({
    action: 'price.deleted',
    entity: 'MedicalAidPrice',
    entityId: price._id,
    before: price,
    meta: { medicalAid: aid.code },
  });
  res.status(204).end();
});

/**
 * Upload a price list CSV (columns: tariff_code, insurance_provider, price, copayment_abs).
 * New providers are created as medical aids; existing prices are updated.
 */
medicalAidsRouter.post('/prices/import', adminOnly, csvUpload, async (req, res) => {
  if (!req.file) throw badRequest('Attach a CSV file in the "file" field');
  const result = await importMedicalAidPrices(labIdOf(req), req.file.buffer);
  await audit({
    action: 'price.imported',
    entity: 'MedicalAidPrice',
    meta: {
      file: req.file.originalname,
      total: result.total,
      inserted: result.inserted,
      updated: result.updated,
      skipped: result.skipped.length,
      medicalAidsCreated: result.medicalAidsCreated,
    },
  });
  res.json(result);
});
