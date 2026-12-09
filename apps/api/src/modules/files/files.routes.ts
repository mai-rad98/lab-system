import { Router } from 'express';
import { objectId } from '@lab/shared';
import { authenticate } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { storage } from '../../lib/storage';
import { audit } from '../audit/audit.service';
import { FileModel } from './file.model';

export const filesRouter = Router();
filesRouter.use(authenticate);

/**
 * Decrypts and streams a stored file. Allowed for lab staff of the file's lab and for the
 * person who uploaded it. Anyone else gets 404 (not 403) so file ids can't be probed.
 */
filesRouter.get('/:id', async (req, res) => {
  const file = await FileModel.findById(objectId.parse(req.params.id)).lean();
  const user = req.user!;
  const allowed =
    file &&
    ((user.labId && String(file.labId) === user.labId) || String(file.uploadedBy) === user.id);
  if (!file || !allowed) throw notFound('File not found');
  const data = await storage.get(file.storageKey);
  await audit({
    action: 'file.viewed',
    entity: 'File',
    entityId: file._id,
    labId: String(file.labId),
  });
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${encodeURIComponent(file.originalName)}"`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(data);
});
