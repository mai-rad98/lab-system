import { Router } from 'express';
import { z } from 'zod';
import { pagination, REQUEST_STATUSES, type RequestStatus } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { escapeRegex } from '../../lib/http';
import { DoctorModel } from '../doctors/doctor.model';
import { FileModel } from '../files/file.model';
import { TestRequestModel } from './request.model';

/** Lab-side requests: /api/requests (read-only in Phase 3; capture and processing come in Phase 4). */
export const requestsRouter = Router();
requestsRouter.use(authenticate, requireRole('LAB_ADMIN'));

const listQuery = pagination.extend({
  status: z.union([z.enum(REQUEST_STATUSES), z.literal('OPEN')]).optional(),
  source: z.enum(['electronic', 'scanned']).optional(),
  q: z.string().trim().max(100).optional(),
});

const OPEN: RequestStatus[] = ['SUBMITTED', 'PENDING_CAPTURE'];

requestsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.status === 'OPEN') filter.status = { $in: OPEN };
  else if (q.status) filter.status = q.status;
  if (q.source) filter.source = q.source;
  if (q.q) {
    const re = { $regex: escapeRegex(q.q), $options: 'i' };
    filter.$or = [
      { requestNo: re },
      { 'patient.firstName': re },
      { 'patient.lastName': re },
      { 'patient.omang': q.q },
      { patientNameHint: re },
    ];
  }
  const [items, total, openCount] = await Promise.all([
    TestRequestModel.find(filter)
      .sort({ urgency: -1, createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .select('-statusHistory')
      .lean(),
    TestRequestModel.countDocuments(filter),
    TestRequestModel.countDocuments({ status: { $in: OPEN } }),
  ]);
  const doctors = await DoctorModel.find({ _id: { $in: items.map((i) => i.doctorId) } })
    .select('name practiceName phone')
    .lean();
  const byId = new Map(doctors.map((d) => [String(d._id), d]));
  res.json({
    items: items.map((i) => ({ ...i, doctor: byId.get(String(i.doctorId)) })),
    total,
    page: q.page,
    limit: q.limit,
    openCount,
  });
});

requestsRouter.get('/:id', async (req, res) => {
  const request = await TestRequestModel.findById(String(req.params.id))
    .populate('statusHistory.by', 'name role')
    .lean();
  if (!request) throw notFound('Request not found');
  const [doctor, file] = await Promise.all([
    DoctorModel.findById(request.doctorId)
      .select('name email phone clinic practiceName practiceNumbers hpcbNumber')
      .lean(),
    request.scannedFileId
      ? FileModel.findById(request.scannedFileId)
          .select('originalName mimeType size createdAt')
          .lean()
      : null,
  ]);
  res.json({ request, doctor, file });
});
