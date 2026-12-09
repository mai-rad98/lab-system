import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { NotificationModel } from './notification.model';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const listQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

notificationsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = { userId: req.user!.id };
  if (q.unread === 'true') filter.readAt = null;
  const [items, unread] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).limit(q.limit).lean(),
    NotificationModel.countDocuments({ userId: req.user!.id, readAt: null }),
  ]);
  res.json({ items, unread });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await NotificationModel.updateMany(
    { userId: req.user!.id, readAt: null },
    { readAt: new Date() },
  );
  res.status(204).end();
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const n = await NotificationModel.findOneAndUpdate(
    { _id: String(req.params.id), userId: req.user!.id },
    { readAt: new Date() },
    { new: true },
  );
  if (!n) throw notFound('Notification not found');
  res.json({ notification: n });
});
