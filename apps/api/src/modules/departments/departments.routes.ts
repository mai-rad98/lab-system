import { Router } from 'express';
import { departmentSchema, reorderSchema, type DepartmentInput } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { audit } from '../audit/audit.service';
import { RotationModel, StaffAssignmentModel } from '../rotations/rotation.models';
import { TestModel } from '../tests/test.model';
import { DepartmentModel } from './department.model';

export const departmentsRouter = Router();
departmentsRouter.use(authenticate, requireRole('LAB_ADMIN', 'SCIENTIST'));
const adminOnly = requireRole('LAB_ADMIN');

/** Departments in processing order. */
departmentsRouter.get('/', async (_req, res) => {
  const items = await DepartmentModel.find().sort({ priority: 1 }).lean();
  res.json({ items });
});

departmentsRouter.post('/', adminOnly, validateBody(departmentSchema), async (req, res) => {
  const input = req.body as DepartmentInput;
  const last = await DepartmentModel.findOne().sort({ priority: -1 }).select('priority').lean();
  const dept = await DepartmentModel.create({ ...input, priority: (last?.priority ?? -1) + 1 });
  await audit({
    action: 'department.created',
    entity: 'Department',
    entityId: dept._id,
    after: dept,
  });
  res.status(201).json({ department: dept });
});

departmentsRouter.patch(
  '/:id',
  adminOnly,
  validateBody(departmentSchema.partial()),
  async (req, res) => {
    const dept = await DepartmentModel.findById(req.params.id);
    if (!dept) throw notFound('Department not found');
    const before = dept.toObject();
    dept.set(req.body);
    await dept.save();
    await audit({
      action: 'department.updated',
      entity: 'Department',
      entityId: dept._id,
      before,
      after: dept,
    });
    res.json({ department: dept });
  },
);

/** Set the processing order. Must list every department of the lab exactly once. */
departmentsRouter.put('/order', adminOnly, validateBody(reorderSchema), async (req, res) => {
  const { ids } = req.body as { ids: string[] };
  const existing = (await DepartmentModel.find().select('_id').lean()).map((d) => String(d._id));
  if (existing.length !== ids.length || !existing.every((id) => ids.includes(id))) {
    throw badRequest('The order must include every department exactly once');
  }
  await Promise.all(
    ids.map((id, priority) => DepartmentModel.updateOne({ _id: id }, { priority })),
  );
  await audit({ action: 'department.reordered', entity: 'Department', after: { ids } });
  const items = await DepartmentModel.find().sort({ priority: 1 }).lean();
  res.json({ items });
});

/** Only unused departments can be deleted; otherwise deactivate them. */
departmentsRouter.delete('/:id', adminOnly, async (req, res) => {
  const dept = await DepartmentModel.findById(req.params.id);
  if (!dept) throw notFound('Department not found');
  const [tests, rotations, assignments] = await Promise.all([
    TestModel.countDocuments({ departmentId: dept._id }),
    RotationModel.countDocuments({ departmentIds: dept._id }),
    StaffAssignmentModel.countDocuments({ departmentId: dept._id }),
  ]);
  if (tests || rotations || assignments) {
    throw conflict(
      `This department is used by ${tests} test(s), ${rotations} rotation(s) and ${assignments} assignment(s). Deactivate it instead.`,
    );
  }
  await dept.deleteOne();
  await audit({
    action: 'department.deleted',
    entity: 'Department',
    entityId: dept._id,
    before: dept,
  });
  res.status(204).end();
});
