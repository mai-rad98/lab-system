import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { Icd10CodeModel, TariffCodeModel } from './reference.models';

const searchSchema = z.object({
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Codes starting with the query rank first, then description matches. */
function searchFilter(q: string) {
  if (!q) return {};
  const re = escapeRegex(q);
  return {
    $or: [
      { code: { $regex: `^${re}`, $options: 'i' } },
      { description: { $regex: re, $options: 'i' } },
    ],
  };
}

export const referenceRouter = Router();
referenceRouter.use(authenticate);

referenceRouter.get('/icd10', async (req, res) => {
  const { q, limit } = searchSchema.parse(req.query);
  const items = await Icd10CodeModel.find(searchFilter(q)).sort({ code: 1 }).limit(limit).lean();
  res.json({ items });
});

referenceRouter.get('/tariffs', async (req, res) => {
  const { q, limit } = searchSchema.parse(req.query);
  const items = await TariffCodeModel.find(searchFilter(q)).sort({ code: 1 }).limit(limit).lean();
  res.json({ items });
});
