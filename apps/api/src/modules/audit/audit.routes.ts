import { Router } from 'express';
import { z } from 'zod';
import { objectId, pagination } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { AuditLogModel } from './audit.model';

const querySchema = pagination.extend({
  labId: objectId.optional(),
  entity: z.string().optional(),
  entityId: z.string().optional(),
  action: z.string().optional(),
});

export const auditRouter = Router();

/** Lab admins see only their own lab's audit trail; super-admins can filter by any lab. */
auditRouter.get('/', authenticate, requireRole('LAB_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const q = querySchema.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (req.user!.role === 'LAB_ADMIN') filter.labId = req.user!.labId;
  else if (q.labId) filter.labId = q.labId;
  if (q.entity) filter.entity = q.entity;
  if (q.entityId) filter.entityId = q.entityId;
  if (q.action) filter.action = q.action;

  const [items, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .populate('userId', 'name email role')
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);
  res.json({ items, total, page: q.page, limit: q.limit });
});
