import { Router } from 'express';
import { z } from 'zod';
import { pagination, SAMPLE_STATUSES } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { escapeRegex } from '../../lib/http';
import { TestRequestModel } from '../requests/request.model';
import { SampleModel } from './sample.model';

/** Samples: /api/samples (reception queue and barcode lookup). */
export const samplesRouter = Router();
samplesRouter.use(authenticate, requireRole('LAB_ADMIN'));

const listQuery = pagination.extend({
  status: z.enum(SAMPLE_STATUSES).optional(),
  q: z.string().trim().max(60).optional(),
});

samplesRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.q) filter.sampleId = { $regex: escapeRegex(q.q.toUpperCase()) };
  const [items, total] = await Promise.all([
    SampleModel.find(filter)
      .sort({ collectedAt: q.status === 'collected' ? 1 : -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    SampleModel.countDocuments(filter),
  ]);
  const requests = await TestRequestModel.find({ _id: { $in: items.map((s) => s.requestId) } })
    .select('requestNo urgency status patient.firstName patient.lastName')
    .lean();
  const byId = new Map(requests.map((r) => [String(r._id), r]));
  res.json({
    items: items.map((s) => ({ ...s, request: byId.get(String(s.requestId)) })),
    total,
    page: q.page,
    limit: q.limit,
  });
});

/** Barcode lookup: the label's sample ID → its request. */
samplesRouter.get('/code/:sampleId', async (req, res) => {
  const sample = await SampleModel.findOne({
    sampleId: String(req.params.sampleId).trim().toUpperCase(),
  }).lean();
  if (!sample) throw notFound('No sample with that ID');
  res.json({ sample });
});
