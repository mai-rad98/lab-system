import { Router } from 'express';
import { z } from 'zod';
import {
  cancelRequestSchema,
  captureSchema,
  collectionSchema,
  objectId,
  pagination,
  receptionSchema,
  REQUEST_STATUSES,
  type RequestStatus,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { notFound } from '../../lib/errors';
import { escapeRegex, labIdOf } from '../../lib/http';
import { DoctorModel } from '../doctors/doctor.model';
import { FileModel } from '../files/file.model';
import { PatientModel } from '../patients/patient.model';
import { SampleModel } from '../samples/sample.model';
import { labCatalogue } from './catalogue';
import {
  cancelRequest,
  captureRequest,
  collectSamples,
  receiveSamples,
  testsAwaitingSample,
} from './intake.service';
import { TestRequestModel } from './request.model';

/** Lab-side requests: /api/requests (inbox, capture, collection, reception). */
export const requestsRouter = Router();
requestsRouter.use(authenticate, requireRole('LAB_ADMIN'));

/** Work queues shown as tabs on the Requests page. */
const QUEUES = {
  TO_CAPTURE: ['SUBMITTED', 'PENDING_CAPTURE'],
  TO_COLLECT: ['CAPTURED', 'REJECTED'],
  TO_RECEIVE: ['COLLECTED'],
} satisfies Record<string, RequestStatus[]>;
type Queue = keyof typeof QUEUES;

const listQuery = pagination.extend({
  status: z
    .union([z.enum(REQUEST_STATUSES), z.enum(['OPEN', 'TO_CAPTURE', 'TO_COLLECT', 'TO_RECEIVE'])])
    .optional(),
  source: z.enum(['electronic', 'scanned']).optional(),
  patientId: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});

requestsRouter.get('/catalogue', async (_req, res) => {
  res.json(await labCatalogue());
});

requestsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.status === 'OPEN') filter.status = { $in: QUEUES.TO_CAPTURE };
  else if (q.status && q.status in QUEUES) filter.status = { $in: QUEUES[q.status as Queue] };
  else if (q.status) filter.status = q.status;
  if (q.patientId) filter.patientId = q.patientId;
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
  const [items, total, ...queueCounts] = await Promise.all([
    TestRequestModel.find(filter)
      .sort({ urgency: -1, createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .select('-statusHistory')
      .lean(),
    TestRequestModel.countDocuments(filter),
    ...Object.values(QUEUES).map((statuses) =>
      TestRequestModel.countDocuments({ status: { $in: statuses } }),
    ),
  ]);
  const counts = Object.fromEntries(Object.keys(QUEUES).map((k, i) => [k, queueCounts[i]]));
  const doctors = await DoctorModel.find({ _id: { $in: items.map((i) => i.doctorId) } })
    .select('name practiceName phone')
    .lean();
  const byId = new Map(doctors.map((d) => [String(d._id), d]));
  res.json({
    items: items.map((i) => ({ ...i, doctor: byId.get(String(i.doctorId)) })),
    total,
    page: q.page,
    limit: q.limit,
    openCount: counts.TO_CAPTURE,
    counts,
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
  const [samples, patient, awaiting] = await Promise.all([
    SampleModel.find({ requestId: request._id })
      .sort({ collectedAt: 1 })
      .populate('collectedBy', 'name')
      .populate('reception.receivedBy', 'name')
      .lean(),
    request.patientId
      ? PatientModel.findById(request.patientId).select('patientNo firstName lastName').lean()
      : null,
    ['CAPTURED', 'REJECTED'].includes(request.status)
      ? testsAwaitingSample(TestRequestModel.hydrate(request))
      : [],
  ]);
  res.json({ request, doctor, file, samples, patient, testsAwaitingSample: awaiting });
});

requestsRouter.post('/:id/capture', validateBody(captureSchema), async (req, res) => {
  const result = await captureRequest(labIdOf(req), req.user!.id, String(req.params.id), req.body);
  res.json(result);
});

requestsRouter.post('/:id/collect', validateBody(collectionSchema), async (req, res) => {
  const result = await collectSamples(labIdOf(req), req.user!.id, String(req.params.id), req.body);
  res.status(201).json(result);
});

requestsRouter.post('/:id/receive', validateBody(receptionSchema), async (req, res) => {
  const result = await receiveSamples(labIdOf(req), req.user!.id, String(req.params.id), req.body);
  res.json(result);
});

requestsRouter.post('/:id/cancel', validateBody(cancelRequestSchema), async (req, res) => {
  const request = await cancelRequest(
    labIdOf(req),
    req.user!.id,
    String(req.params.id),
    req.body.reason,
  );
  res.json({ request });
});
