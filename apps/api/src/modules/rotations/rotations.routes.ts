import { Router } from 'express';
import { z } from 'zod';
import {
  assignmentSchema,
  daysBetween,
  isoDate,
  objectId,
  rosterQuerySchema,
  rotationSchema,
  todayInBotswana,
  type AssignmentInput,
  type RotationInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { badRequest, notFound } from '../../lib/errors';
import { labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { DepartmentModel } from '../departments/department.model';
import { UserModel } from '../users/user.model';
import { RotationModel, StaffAssignmentModel } from './rotation.models';
import {
  buildRoster,
  departmentsForScientist,
  scientistsOnDuty,
  validateRotation,
} from './rotations.service';

const MAX_ROSTER_DAYS = 400;

// ─── /api/rotations ─────────────────────────────────────────────────────────
export const rotationsRouter = Router();
rotationsRouter.use(authenticate, requireRole('LAB_ADMIN'));

rotationsRouter.get('/', async (_req, res) => {
  const items = await RotationModel.find().sort({ active: -1, name: 1 }).lean();
  res.json({ items });
});

rotationsRouter.post('/', validateBody(rotationSchema), async (req, res) => {
  const input = req.body as RotationInput;
  await validateRotation(labIdOf(req), input);
  const rotation = await RotationModel.create(input);
  await audit({
    action: 'rotation.created',
    entity: 'Rotation',
    entityId: rotation._id,
    after: rotation,
  });
  res.status(201).json({ rotation });
});

rotationsRouter.put('/:id', validateBody(rotationSchema), async (req, res) => {
  const rotation = await RotationModel.findById(req.params.id);
  if (!rotation) throw notFound('Rotation not found');
  const input = req.body as RotationInput;
  await validateRotation(labIdOf(req), input, String(rotation._id));
  const before = rotation.toObject();
  rotation.set(input);
  await rotation.save();
  await audit({
    action: 'rotation.updated',
    entity: 'Rotation',
    entityId: rotation._id,
    before,
    after: rotation,
  });
  res.json({ rotation });
});

rotationsRouter.delete('/:id', async (req, res) => {
  const rotation = await RotationModel.findByIdAndDelete(req.params.id);
  if (!rotation) throw notFound('Rotation not found');
  await audit({
    action: 'rotation.deleted',
    entity: 'Rotation',
    entityId: rotation._id,
    before: rotation,
  });
  res.status(204).end();
});

// ─── /api/assignments (manual) ──────────────────────────────────────────────
export const assignmentsRouter = Router();
assignmentsRouter.use(authenticate, requireRole('LAB_ADMIN'));

assignmentsRouter.get('/', async (_req, res) => {
  const items = await StaffAssignmentModel.find().sort({ startDate: -1 }).lean();
  res.json({ items });
});

assignmentsRouter.post('/', validateBody(assignmentSchema), async (req, res) => {
  const labId = labIdOf(req);
  const input = req.body as AssignmentInput;
  const scientist = await UserModel.exists({
    _id: input.userId,
    labId,
    role: 'SCIENTIST',
    status: { $ne: 'disabled' },
  });
  if (!scientist) throw badRequest('Choose an active scientist from this lab');
  if (!(await DepartmentModel.exists({ _id: input.departmentId, active: true })))
    throw badRequest('Choose an active department');

  const end = input.endDate ?? '9999-12-31';
  const overlap = await StaffAssignmentModel.findOne({
    userId: input.userId,
    startDate: { $lte: end },
    $or: [{ endDate: null }, { endDate: { $gte: input.startDate } }],
  }).lean();
  if (overlap) {
    throw badRequest(
      `This scientist already has a manual assignment from ${overlap.startDate}${overlap.endDate ? ` to ${overlap.endDate}` : ' (permanent)'}. Remove it first.`,
    );
  }

  const assignment = await StaffAssignmentModel.create(input);
  await audit({
    action: 'assignment.created',
    entity: 'StaffAssignment',
    entityId: assignment._id,
    after: assignment,
  });
  res.status(201).json({ assignment });
});

assignmentsRouter.delete('/:id', async (req, res) => {
  const assignment = await StaffAssignmentModel.findByIdAndDelete(req.params.id);
  if (!assignment) throw notFound('Assignment not found');
  await audit({
    action: 'assignment.deleted',
    entity: 'StaffAssignment',
    entityId: assignment._id,
    before: assignment,
  });
  res.status(204).end();
});

// ─── /api/roster ────────────────────────────────────────────────────────────
export const rosterRouter = Router();
rosterRouter.use(authenticate, requireRole('LAB_ADMIN', 'SCIENTIST'));

/** Calculated roster for a date range (rotations + manual overrides). */
rosterRouter.get('/', async (req, res) => {
  const { from, to } = rosterQuerySchema.parse(req.query);
  if (daysBetween(from, to) > MAX_ROSTER_DAYS)
    throw badRequest(`Choose a range of at most ${MAX_ROSTER_DAYS} days`);
  res.json({ from, to, entries: await buildRoster(labIdOf(req), from, to) });
});

/** Scientists on duty in a department (default: today in Botswana). */
rosterRouter.get('/on-duty', async (req, res) => {
  const q = z.object({ departmentId: objectId, date: isoDate.optional() }).parse(req.query);
  const date = q.date ?? todayInBotswana();
  const ids = await scientistsOnDuty(labIdOf(req), q.departmentId, date);
  const scientists = await UserModel.find({ _id: { $in: ids } })
    .select('name email canVerify')
    .lean();
  res.json({ date, scientists });
});

/** The logged-in scientist's departments today. */
rosterRouter.get('/me', requireRole('SCIENTIST'), async (req, res) => {
  const date = todayInBotswana();
  const ids = await departmentsForScientist(labIdOf(req), req.user!.id, date);
  const departments = await DepartmentModel.find({ _id: { $in: ids } })
    .select('name code')
    .lean();
  res.json({ date, departments });
});
