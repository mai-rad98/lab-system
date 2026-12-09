import { Router } from 'express';
import {
  createLabSchema,
  labProfileSchema,
  pagination,
  type CreateLabInput,
  type LabProfileInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { conflict, notFound } from '../../lib/errors';
import { labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { UserModel } from '../users/user.model';
import { inviteUser } from '../users/users.service';
import { LabModel } from './lab.model';

export const labsRouter = Router();
labsRouter.use(authenticate);

/** Super-admin: create a lab and invite its first lab administrator. */
labsRouter.post(
  '/',
  requireRole('SUPER_ADMIN'),
  validateBody(createLabSchema),
  async (req, res) => {
    const input = req.body as CreateLabInput;
    if (await LabModel.exists({ code: input.code }))
      throw conflict(`Lab code ${input.code} is already taken`);
    if (await UserModel.exists({ email: input.admin.email }))
      throw conflict('The admin email is already registered');

    const lab = await LabModel.create({
      name: input.name,
      code: input.code,
      email: input.email,
      phone: input.phone,
      address: input.address,
    });
    try {
      const admin = await inviteUser(
        { ...input.admin, role: 'LAB_ADMIN', labId: String(lab._id) },
        lab.name,
      );
      await audit({
        action: 'lab.created',
        entity: 'Lab',
        entityId: lab._id,
        after: lab,
        labId: String(lab._id),
      });
      res
        .status(201)
        .json({ lab, admin: { id: admin._id, email: admin.email, status: admin.status } });
    } catch (err) {
      await LabModel.deleteOne({ _id: lab._id }); // no transaction on standalone Mongo: compensate
      throw err;
    }
  },
);

/** Super-admin: list labs. */
labsRouter.get('/', requireRole('SUPER_ADMIN'), async (req, res) => {
  const { page, limit } = pagination.parse(req.query);
  const [items, total] = await Promise.all([
    LabModel.find()
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    LabModel.countDocuments(),
  ]);
  res.json({ items, total, page, limit });
});

/** Lab staff: their own lab profile. */
labsRouter.get('/current', requireRole('LAB_ADMIN', 'SCIENTIST'), async (req, res) => {
  const lab = await LabModel.findById(labIdOf(req)).lean();
  if (!lab) throw notFound('Lab not found');
  res.json({ lab });
});

/** Lab admin: update profile, banking details, practice numbers and settings. Code is fixed. */
labsRouter.put(
  '/current',
  requireRole('LAB_ADMIN'),
  validateBody(labProfileSchema),
  async (req, res) => {
    const input = req.body as LabProfileInput;
    const lab = await LabModel.findById(labIdOf(req));
    if (!lab) throw notFound('Lab not found');
    const before = lab.toObject();
    lab.set(input);
    await lab.save();
    await audit({ action: 'lab.updated', entity: 'Lab', entityId: lab._id, before, after: lab });
    res.json({ lab });
  },
);
