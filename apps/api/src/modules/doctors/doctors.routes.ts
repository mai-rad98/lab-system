import { Router } from 'express';
import { z } from 'zod';
import {
  registerDoctorSchema,
  updateDoctorSchema,
  type RegisterDoctorInput,
  type UpdateDoctorInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { badRequest, forbidden } from '../../lib/errors';
import { escapeRegex, labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { sendInvite } from '../auth/auth.service';
import { LabModel } from '../labs/lab.model';
import { UserModel } from '../users/user.model';
import { DoctorModel, type DoctorDoc } from './doctor.model';
import { findLabDoctor, registerDoctor } from './doctors.service';

/** Lab-side doctor management: /api/doctors */
export const doctorsRouter = Router();
doctorsRouter.use(authenticate, requireRole('LAB_ADMIN'));

/** Doctor as seen by one lab: their link status here and whether they've activated their account. */
async function present(doctors: DoctorDoc[] | DoctorDoc, labId: string) {
  const list = Array.isArray(doctors) ? doctors : [doctors];
  const users = await UserModel.find({ _id: { $in: list.map((d) => d.userId) } })
    .select('status lastLoginAt')
    .lean();
  const byUser = new Map(users.map((u) => [String(u._id), u]));
  const out = list.map((d) => {
    const link = d.labs.find((l) => String(l.labId) === labId);
    const user = byUser.get(String(d.userId));
    return {
      _id: d._id,
      name: d.name,
      email: d.email,
      phone: d.phone,
      clinic: d.clinic,
      practiceName: d.practiceName,
      hpcbNumber: d.hpcbNumber,
      practiceNumbers: d.practiceNumbers,
      linkStatus: link?.status ?? 'inactive',
      registeredAt: link?.registeredAt,
      accountStatus: user?.status ?? 'invited',
      lastLoginAt: user?.lastLoginAt,
      otherLabs: d.labs.length - 1,
    };
  });
  return Array.isArray(doctors) ? out : out[0];
}

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

doctorsRouter.get('/', async (req, res) => {
  const labId = labIdOf(req);
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = q.status
    ? { labs: { $elemMatch: { labId, status: q.status } } }
    : { 'labs.labId': labId };
  if (q.q) {
    const re = { $regex: escapeRegex(q.q), $options: 'i' };
    filter.$or = [{ name: re }, { email: re }, { phone: re }, { clinic: re }, { practiceName: re }];
  }
  const doctors = await DoctorModel.find(filter).sort({ name: 1 }).limit(500);
  res.json({ items: await present(doctors, labId) });
});

doctorsRouter.post('/', validateBody(registerDoctorSchema), async (req, res) => {
  const labId = labIdOf(req);
  const { doctor, outcome } = await registerDoctor(
    labId,
    req.user!.id,
    req.body as RegisterDoctorInput,
  );
  res
    .status(outcome === 'invited' ? 201 : 200)
    .json({ doctor: await present(doctor, labId), outcome });
});

doctorsRouter.get('/:id', async (req, res) => {
  const labId = labIdOf(req);
  res.json({ doctor: await present(await findLabDoctor(labId, req.params.id), labId) });
});

/**
 * Doctors own their profile once they've activated their account. Before that, the lab that
 * registered them (and only that lab) can correct the details.
 */
doctorsRouter.put('/:id', validateBody(updateDoctorSchema), async (req, res) => {
  const labId = labIdOf(req);
  const doctor = await findLabDoctor(labId, req.params.id);
  const user = await UserModel.findById(doctor.userId);
  if (user?.status !== 'invited' || doctor.labs.length > 1) {
    throw forbidden(
      'This doctor manages their own profile. Ask them to update it from their account.',
    );
  }
  const before = doctor.toObject();
  doctor.set(req.body as UpdateDoctorInput);
  await doctor.save();
  user.name = doctor.name;
  user.phone = doctor.phone;
  await user.save();
  await audit({
    action: 'doctor.updated',
    entity: 'Doctor',
    entityId: doctor._id,
    before,
    after: doctor,
  });
  res.json({ doctor: await present(doctor, labId) });
});

async function setLinkStatus(labId: string, id: unknown, status: 'active' | 'inactive') {
  const doctor = await findLabDoctor(labId, id);
  const link = doctor.labs.find((l) => String(l.labId) === labId)!;
  link.status = status;
  await doctor.save();
  await audit({
    action: status === 'active' ? 'doctor.reactivated' : 'doctor.deactivated',
    entity: 'Doctor',
    entityId: doctor._id,
  });
  return doctor;
}

/** Stop accepting requests from this doctor (their account and other labs are unaffected). */
doctorsRouter.post('/:id/deactivate', async (req, res) => {
  const labId = labIdOf(req);
  res.json({ doctor: await present(await setLinkStatus(labId, req.params.id, 'inactive'), labId) });
});

doctorsRouter.post('/:id/reactivate', async (req, res) => {
  const labId = labIdOf(req);
  res.json({ doctor: await present(await setLinkStatus(labId, req.params.id, 'active'), labId) });
});

doctorsRouter.post('/:id/resend-invite', async (req, res) => {
  const labId = labIdOf(req);
  const doctor = await findLabDoctor(labId, req.params.id);
  const user = await UserModel.findById(doctor.userId);
  if (!user || user.status !== 'invited')
    throw badRequest('This doctor has already activated their account');
  const lab = await LabModel.findById(labId).select('name').lean();
  await sendInvite(user, lab?.name ?? 'Your laboratory');
  await audit({ action: 'doctor.invite_resent', entity: 'Doctor', entityId: doctor._id });
  res.json({ message: `Invite sent to ${doctor.email}` });
});
