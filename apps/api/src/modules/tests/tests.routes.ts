import { Router } from 'express';
import { z } from 'zod';
import { objectId, round2, testSchema, type TestInput } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { badRequest, notFound } from '../../lib/errors';
import { escapeRegex } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { DepartmentModel } from '../departments/department.model';
import { TariffCodeModel } from '../reference/reference.models';
import { TestModel } from './test.model';

export const testsRouter = Router();
testsRouter.use(authenticate, requireRole('LAB_ADMIN', 'SCIENTIST'));
const adminOnly = requireRole('LAB_ADMIN');

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  departmentId: objectId.optional(),
  active: z.enum(['true', 'false']).optional(),
});

/** Checks references and fills in the default cash price (sum of tariff base prices). */
async function prepare(input: TestInput) {
  const dept = await DepartmentModel.findById(input.departmentId).select('_id').lean();
  if (!dept)
    throw badRequest('Choose a department from this lab', [
      { path: 'departmentId', message: 'Unknown department' },
    ]);

  const tariffs = await TariffCodeModel.find({ code: { $in: input.tariffCodes } }).lean();
  const missing = input.tariffCodes.filter((c) => !tariffs.some((t) => t.code === c));
  if (missing.length) {
    throw badRequest(`Unknown tariff code(s): ${missing.join(', ')}`, [
      { path: 'tariffCodes', message: `Unknown: ${missing.join(', ')}` },
    ]);
  }
  const cashPrice = input.cashPrice ?? round2(tariffs.reduce((sum, t) => sum + t.basePrice, 0));
  return { ...input, cashPrice };
}

testsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.departmentId) filter.departmentId = q.departmentId;
  if (q.active) filter.active = q.active === 'true';
  if (q.q) {
    const re = { $regex: escapeRegex(q.q), $options: 'i' };
    filter.$or = [{ name: re }, { code: re }, { tariffCodes: q.q }];
  }
  const items = await TestModel.find(filter).sort({ name: 1 }).lean();
  res.json({ items });
});

testsRouter.get('/:id', async (req, res) => {
  const test = await TestModel.findById(req.params.id).lean();
  if (!test) throw notFound('Test not found');
  const tariffs = await TariffCodeModel.find({ code: { $in: test.tariffCodes } }).lean();
  res.json({ test, tariffs });
});

testsRouter.post('/', adminOnly, validateBody(testSchema), async (req, res) => {
  const test = await TestModel.create(await prepare(req.body));
  await audit({ action: 'test.created', entity: 'Test', entityId: test._id, after: test });
  res.status(201).json({ test });
});

testsRouter.put('/:id', adminOnly, validateBody(testSchema), async (req, res) => {
  const test = await TestModel.findById(req.params.id);
  if (!test) throw notFound('Test not found');
  const before = test.toObject();
  test.set(await prepare(req.body));
  await test.save();
  await audit({ action: 'test.updated', entity: 'Test', entityId: test._id, before, after: test });
  res.json({ test });
});
