import { Router } from 'express';
import { z } from 'zod';
import { isoDate, objectId, pagination, updatePatientSchema } from '@lab/shared';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { notFound } from '../../lib/errors';
import { escapeRegex, labIdOf } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { DoctorModel } from '../doctors/doctor.model';
import { assertOmangFree, matchPatients, testHistory } from '../requests/intake.service';
import { TestRequestModel } from '../requests/request.model';
import { PatientModel } from './patient.model';

/** The lab's patients: /api/patients */
export const patientsRouter = Router();
patientsRouter.use(authenticate, requireRole('LAB_ADMIN'));

const listQuery = pagination.extend({ q: z.string().trim().max(100).optional() });

patientsRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.q) {
    const words = q.q.split(/\s+/).filter(Boolean).map(escapeRegex);
    const digits = q.q.replace(/\D/g, '');
    filter.$or = [
      { patientNo: { $regex: escapeRegex(q.q), $options: 'i' } },
      ...(digits.length >= 4
        ? [{ omang: { $regex: `^${digits}` } }, { phone: { $regex: digits.slice(-8) } }]
        : []),
      // every word must match the first or last name
      {
        $and: words.map((w) => ({
          $or: [
            { firstName: { $regex: w, $options: 'i' } },
            { lastName: { $regex: w, $options: 'i' } },
          ],
        })),
      },
    ];
  }
  const [items, total] = await Promise.all([
    PatientModel.find(filter)
      .sort({ lastName: 1, firstName: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    PatientModel.countDocuments(filter),
  ]);
  res.json({ items, total, page: q.page, limit: q.limit });
});

const matchQuery = z.object({
  omang: z
    .string()
    .trim()
    .regex(/^\d{9}$/)
    .optional()
    .catch(undefined),
  lastName: z.string().trim().min(2).max(60).optional().catch(undefined),
  dateOfBirth: isoDate.optional().catch(undefined),
  phone: z.string().trim().max(20).optional().catch(undefined),
});

/** Possible existing records for the patient being captured. */
patientsRouter.get('/match', async (req, res) => {
  res.json({ items: await matchPatients(matchQuery.parse(req.query)) });
});

patientsRouter.get('/:id', async (req, res) => {
  const patient = await PatientModel.findById(objectId.parse(req.params.id)).lean();
  if (!patient) throw notFound('Patient not found');
  const requests = await TestRequestModel.find({ patientId: patient._id })
    .sort({ requestDate: -1, createdAt: -1 })
    .limit(100)
    .select(
      'requestNo requestDate status urgency tests doctorId billing.medicalAidCode billing.type',
    )
    .lean();
  const doctors = await DoctorModel.find({ _id: { $in: requests.map((r) => r.doctorId) } })
    .select('name')
    .lean();
  const names = new Map(doctors.map((d) => [String(d._id), d.name]));
  res.json({
    patient,
    requests: requests.map((r) => ({ ...r, doctorName: names.get(String(r.doctorId)) })),
  });
});

patientsRouter.put('/:id', validateBody(updatePatientSchema), async (req, res) => {
  const patient = await PatientModel.findById(objectId.parse(req.params.id));
  if (!patient) throw notFound('Patient not found');
  await assertOmangFree(req.body.omang, String(patient._id));
  const before = patient.toObject();
  patient.set({ omang: undefined, passportNo: undefined, email: undefined, address: undefined });
  patient.set(req.body);
  await patient.save();
  await audit({
    action: 'patient.updated',
    entity: 'Patient',
    entityId: patient._id,
    before,
    after: patient,
  });
  res.json({ patient });
});

const historyQuery = z.object({
  testIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : []))
    .pipe(z.array(objectId).max(50)),
  excludeRequestId: objectId.optional(),
});

/** Earlier requests with the same tests + repeat warnings (shown during capture). */
patientsRouter.get('/:id/test-history', async (req, res) => {
  const id = objectId.parse(req.params.id);
  const q = historyQuery.parse(req.query);
  if (!(await PatientModel.exists({ _id: id }))) throw notFound('Patient not found');
  res.json(await testHistory(labIdOf(req), id, q.testIds, q.excludeRequestId));
});
