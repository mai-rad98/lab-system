import { Router } from 'express';
import {
  inviteStaffSchema,
  updateStaffSchema,
  type InviteStaffInput,
  type UpdateStaffInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { sendInvite } from '../auth/auth.service';
import { SessionModel } from '../auth/session.model';
import { LabModel } from '../labs/lab.model';
import { UserModel } from '../users/user.model';
import { inviteUser } from '../users/users.service';

export const staffRouter = Router();
staffRouter.use(authenticate, requireRole('LAB_ADMIN'));

const STAFF_FIELDS = 'name email phone role canVerify status lastLoginAt createdAt';

/** Users are global, so every query here filters by the admin's lab explicitly. */
async function findStaff(labId: string, id: unknown) {
  const user = await UserModel.findOne({
    _id: String(id),
    labId,
    role: { $in: ['LAB_ADMIN', 'SCIENTIST'] },
  });
  if (!user) throw notFound('Staff member not found');
  return user;
}

async function assertNotLastAdmin(labId: string, userId: unknown) {
  const others = await UserModel.countDocuments({
    labId,
    role: 'LAB_ADMIN',
    status: 'active',
    _id: { $ne: userId },
  });
  if (others === 0) throw conflict('The lab must keep at least one active lab admin');
}

staffRouter.get('/', async (req, res) => {
  const items = await UserModel.find({
    labId: labIdOf(req),
    role: { $in: ['LAB_ADMIN', 'SCIENTIST'] },
  })
    .select(STAFF_FIELDS)
    .sort({ status: 1, name: 1 })
    .lean();
  res.json({ items });
});

staffRouter.post('/', validateBody(inviteStaffSchema), async (req, res) => {
  const labId = labIdOf(req);
  const lab = await LabModel.findById(labId).select('name').lean();
  const input = req.body as InviteStaffInput;
  const user = await inviteUser({ ...input, labId }, lab?.name ?? 'Your laboratory');
  res.status(201).json({ user: await UserModel.findById(user._id).select(STAFF_FIELDS).lean() });
});

staffRouter.patch('/:id', validateBody(updateStaffSchema), async (req, res) => {
  const labId = labIdOf(req);
  const user = await findStaff(labId, req.params.id);
  const input = req.body as UpdateStaffInput;
  if (input.role && input.role !== 'LAB_ADMIN' && user.role === 'LAB_ADMIN') {
    if (String(user._id) === req.user!.id)
      throw badRequest('You cannot remove your own admin role');
    await assertNotLastAdmin(labId, user._id);
  }
  const before = user.toObject();
  user.set(input);
  await user.save();
  await audit({ action: 'staff.updated', entity: 'User', entityId: user._id, before, after: user });
  res.json({ user: await UserModel.findById(user._id).select(STAFF_FIELDS).lean() });
});

/** Disabling signs the user out everywhere and blocks login. Records are kept for the audit trail. */
staffRouter.post('/:id/disable', async (req, res) => {
  const labId = labIdOf(req);
  const user = await findStaff(labId, req.params.id);
  if (String(user._id) === req.user!.id) throw badRequest('You cannot disable your own account');
  if (user.role === 'LAB_ADMIN') await assertNotLastAdmin(labId, user._id);
  user.status = 'disabled';
  await user.save();
  await SessionModel.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() });
  await audit({ action: 'staff.disabled', entity: 'User', entityId: user._id });
  res.json({ user: await UserModel.findById(user._id).select(STAFF_FIELDS).lean() });
});

/** Re-enabling returns the user to active, or to invited if they never set a password. */
staffRouter.post('/:id/enable', async (req, res) => {
  const user = await findStaff(labIdOf(req), req.params.id);
  if (user.status !== 'disabled') throw badRequest('This account is not disabled');
  const withHash = await UserModel.findById(user._id).select('+passwordHash');
  user.status = withHash?.passwordHash ? 'active' : 'invited';
  await user.save();
  await audit({ action: 'staff.enabled', entity: 'User', entityId: user._id });
  res.json({ user: await UserModel.findById(user._id).select(STAFF_FIELDS).lean() });
});

staffRouter.post('/:id/resend-invite', async (req, res) => {
  const labId = labIdOf(req);
  const user = await findStaff(labId, req.params.id);
  if (user.status !== 'invited')
    throw badRequest('This person has already activated their account');
  const lab = await LabModel.findById(labId).select('name').lean();
  await sendInvite(user, lab?.name ?? 'Your laboratory');
  await audit({ action: 'staff.invite_resent', entity: 'User', entityId: user._id });
  res.json({ message: `Invite sent to ${user.email}` });
});
