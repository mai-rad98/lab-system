import { Router } from 'express';
import { z } from 'zod';
import {
  electronicRequestSchema,
  objectId,
  pagination,
  REQUEST_STATUSES,
  scannedRequestSchema,
  updateDoctorSchema,
  type UpdateDoctorInput,
} from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { scanUpload } from '../../middleware/upload';
import { validateBody } from '../../middleware/validate';
import { runAsLab, runAsSystem } from '../../lib/context';
import { badRequest, notFound } from '../../lib/errors';
import { audit } from '../audit/audit.service';
import { DepartmentModel } from '../departments/department.model';
import { FileModel } from '../files/file.model';
import { LabModel } from '../labs/lab.model';
import { MedicalAidModel } from '../medicalAids/medicalAid.models';
import { TestRequestModel } from '../requests/request.model';
import { createElectronicRequest, createScannedRequest } from '../requests/requests.service';
import { TestModel } from '../tests/test.model';
import { UserModel } from '../users/user.model';
import { assertCanOrderFrom, doctorForUser } from './doctors.service';

/** The doctor's own portal: /api/doctor */
export const doctorPortalRouter = Router();
doctorPortalRouter.use(authenticate, requireRole('DOCTOR'));

async function labsFor(labIds: unknown[]) {
  const labs = await LabModel.find({ _id: { $in: labIds } })
    .select('name code phone email address active')
    .lean();
  return new Map(labs.map((l) => [String(l._id), l]));
}

doctorPortalRouter.get('/me', async (req, res) => {
  const doctor = await doctorForUser(req.user!.id);
  const labs = await labsFor(doctor.labs.map((l) => l.labId));
  res.json({
    doctor: {
      ...doctor.toObject(),
      labs: doctor.labs.map((l) => {
        const lab = labs.get(String(l.labId));
        return {
          labId: l.labId,
          status: l.status,
          name: lab?.name,
          code: lab?.code,
          phone: lab?.phone,
          acceptingRequests: l.status === 'active' && !!lab?.active,
        };
      }),
    },
  });
});

doctorPortalRouter.put('/me', validateBody(updateDoctorSchema), async (req, res) => {
  const doctor = await doctorForUser(req.user!.id);
  const before = doctor.toObject();
  doctor.set(req.body as UpdateDoctorInput);
  await doctor.save();
  await UserModel.updateOne({ _id: req.user!.id }, { name: doctor.name, phone: doctor.phone });
  await audit({
    action: 'doctor.profile_updated',
    entity: 'Doctor',
    entityId: doctor._id,
    before,
    after: doctor,
  });
  res.json({ doctor });
});

/** What a doctor can order from one lab: active tests (grouped by department) and accepted medical aids. */
doctorPortalRouter.get('/labs/:labId/catalogue', async (req, res) => {
  const labId = objectId.parse(req.params.labId);
  await assertCanOrderFrom(await doctorForUser(req.user!.id), labId);
  const [departments, tests, medicalAids] = await runAsLab(labId, () =>
    Promise.all([
      DepartmentModel.find({ active: true }).sort({ priority: 1 }).select('name code').lean(),
      TestModel.find({ active: true })
        .sort({ name: 1 })
        .select('name code departmentId sampleType container turnaroundHours description')
        .lean(),
      MedicalAidModel.find({ active: true })
        .sort({ code: 1 })
        .select('code name requiresMemberNo requiresIcd10')
        .lean(),
    ]),
  );
  res.json({ departments, tests, medicalAids });
});

doctorPortalRouter.post('/requests', validateBody(electronicRequestSchema), async (req, res) => {
  const request = await createElectronicRequest(
    await doctorForUser(req.user!.id),
    req.user!.id,
    req.body,
  );
  res.status(201).json({ request });
});

doctorPortalRouter.post('/requests/scan', scanUpload, async (req, res) => {
  if (!req.file) throw badRequest('Attach the scanned request form');
  const input = scannedRequestSchema.parse(req.body ?? {});
  const request = await createScannedRequest(
    await doctorForUser(req.user!.id),
    req.user!.id,
    input,
    req.file,
  );
  res.status(201).json({ request });
});

const listQuery = pagination.extend({
  status: z.enum(REQUEST_STATUSES).optional(),
  labId: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});

/** The doctor's requests across all their labs (explicitly filtered by doctorId). */
doctorPortalRouter.get('/requests', async (req, res) => {
  const doctor = await doctorForUser(req.user!.id);
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = { doctorId: doctor._id };
  if (q.status) filter.status = q.status;
  if (q.labId) filter.labId = q.labId;
  if (q.q) {
    const re = { $regex: q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [
      { requestNo: re },
      { 'patient.firstName': re },
      { 'patient.lastName': re },
      { patientNameHint: re },
    ];
  }
  const [items, total] = await runAsSystem(() =>
    Promise.all([
      TestRequestModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .select('-statusHistory')
        .lean(),
      TestRequestModel.countDocuments(filter),
    ]),
  );
  const labs = await labsFor([...new Set(items.map((i) => String(i.labId)))]);
  res.json({
    items: items.map((i) => ({ ...i, labName: labs.get(String(i.labId))?.name })),
    total,
    page: q.page,
    limit: q.limit,
  });
});

doctorPortalRouter.get('/requests/:id', async (req, res) => {
  const doctor = await doctorForUser(req.user!.id);
  const request = await runAsSystem(() =>
    TestRequestModel.findOne({ _id: objectId.parse(req.params.id), doctorId: doctor._id }).lean(),
  );
  if (!request) throw notFound('Request not found');
  const [labs, file] = await Promise.all([
    labsFor([request.labId]),
    request.scannedFileId
      ? FileModel.findById(request.scannedFileId).select('originalName mimeType size').lean()
      : null,
  ]);
  const lab = labs.get(String(request.labId));
  res.json({ request: { ...request, labName: lab?.name, labPhone: lab?.phone }, file });
});
