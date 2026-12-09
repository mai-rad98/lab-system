import {
  addDays,
  canTransition,
  daysBetween,
  normaliseBwPhone,
  QUALITY_CHECK_LABELS,
  REQUEST_STATUS_LABELS,
  todayInBotswana,
  type CaptureInput,
  type CollectionInput,
  type PatientInput,
  type ReceptionInput,
  type RequestStatus,
} from '@lab/shared';
import { nextSeq, yymmdd } from '../../lib/counters';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { requestCancelledEmail, samplesRejectedEmail } from '../../lib/emails';
import { escapeRegex } from '../../lib/http';
import { audit } from '../audit/audit.service';
import { DoctorModel } from '../doctors/doctor.model';
import { LabModel } from '../labs/lab.model';
import { notify } from '../notifications/notifications.service';
import { PatientModel, type PatientDoc } from '../patients/patient.model';
import { SampleModel, type SampleDoc } from '../samples/sample.model';
import { TestRequestModel, type TestRequestDoc } from './request.model';
import { resolveOrder } from './requests.service';

const fieldError = (path: string, message: string) => badRequest(message, [{ path, message }]);

async function loadLab(labId: string) {
  const lab = await LabModel.findById(labId).select('name code settings').lean();
  if (!lab) throw notFound('Lab not found');
  return lab;
}

async function loadRequest(requestId: string) {
  const request = await TestRequestModel.findById(requestId);
  if (!request) throw notFound('Request not found');
  return request;
}

/** Moves a request to a new status, enforcing the shared status machine. */
function transition(request: TestRequestDoc, to: RequestStatus, userId: string, note?: string) {
  const from = request.status as RequestStatus;
  if (!canTransition(from, to))
    throw conflict(
      `This request is "${REQUEST_STATUS_LABELS[from]}" and cannot be moved to "${REQUEST_STATUS_LABELS[to]}"`,
    );
  request.status = to;
  request.statusHistory.push({ status: to, by: userId, note, at: new Date() });
}

const fullName = (p: { firstName?: string | null; lastName?: string | null }) =>
  `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();

/** Tells the requesting doctor (in-app and by email) about something on their request. */
async function notifyDoctor(
  request: TestRequestDoc,
  input: {
    type: string;
    title: string;
    body: string;
    email: { subject: string; html: string; text: string };
  },
) {
  const doctor = await DoctorModel.findById(request.doctorId).select('userId').lean();
  if (!doctor?.userId) return;
  await notify({
    userIds: [String(doctor.userId)],
    labId: String(request.labId),
    type: input.type,
    title: input.title,
    body: input.body,
    link: `/doctor/requests/${request._id}`,
    email: input.email,
  });
}

// ─── Patients ───────────────────────────────────────────────────────────────

/** Candidate patients for a capture: same Omang, same surname + date of birth, or same phone. */
export async function matchPatients(q: {
  omang?: string;
  lastName?: string;
  dateOfBirth?: string;
  phone?: string;
}) {
  const or: Record<string, unknown>[] = [];
  if (q.omang) or.push({ omang: q.omang });
  if (q.lastName && q.dateOfBirth)
    or.push({
      lastName: { $regex: `^${escapeRegex(q.lastName.trim())}$`, $options: 'i' },
      dateOfBirth: q.dateOfBirth,
    });
  const phone = q.phone ? normaliseBwPhone(q.phone) : null;
  if (phone) or.push({ phone });
  if (!or.length) return [];
  const found = await PatientModel.find({ $or: or }).limit(10).lean();
  return found
    .map((p) => {
      const matchedOn: string[] = [];
      if (q.omang && p.omang === q.omang) matchedOn.push('omang');
      if (
        q.lastName &&
        p.lastName.toLowerCase() === q.lastName.trim().toLowerCase() &&
        p.dateOfBirth === q.dateOfBirth
      )
        matchedOn.push('name_dob');
      if (phone && p.phone === phone) matchedOn.push('phone');
      return { ...p, matchedOn };
    })
    .sort(
      (a, b) =>
        Number(b.matchedOn.includes('omang')) - Number(a.matchedOn.includes('omang')) ||
        b.matchedOn.length - a.matchedOn.length,
    );
}

/** Refuses an Omang that already belongs to another patient of this lab. */
export async function assertOmangFree(omang: string | undefined, exceptId?: string) {
  if (!omang) return;
  const other = await PatientModel.findOne({
    omang,
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).lean();
  if (other)
    throw conflict(`Omang ${omang} already belongs to ${fullName(other)} (${other.patientNo})`, [
      {
        path: 'patient.omang',
        message: `Already registered to ${fullName(other)} (${other.patientNo})`,
        patientId: String(other._id),
      },
    ]);
}

async function createPatient(labId: string, labCode: string, input: PatientInput) {
  const seq = await nextSeq(`patient:${labId}`);
  return PatientModel.create({
    ...input,
    patientNo: `${labCode}-P${String(seq).padStart(6, '0')}`,
  });
}

// ─── Capture ────────────────────────────────────────────────────────────────

/**
 * Confirms an electronic request or types in a scanned one: corrects the order, links (or creates)
 * the patient record and moves the request to CAPTURED.
 */
export async function captureRequest(
  labId: string,
  userId: string,
  requestId: string,
  input: CaptureInput,
) {
  const lab = await loadLab(labId);
  const request = await loadRequest(requestId);
  if (!['SUBMITTED', 'PENDING_CAPTURE'].includes(request.status))
    throw conflict('This request has already been captured');

  const order = await resolveOrder(input);

  let patient: PatientDoc;
  if (input.patientId) {
    const existing = await PatientModel.findById(input.patientId);
    if (!existing) throw fieldError('patientId', 'Patient not found');
    await assertOmangFree(input.patient.omang, String(existing._id));
    existing.set(input.patient);
    patient = existing;
  } else {
    await assertOmangFree(input.patient.omang);
    patient = await createPatient(labId, lab.code, input.patient);
    await audit({
      action: 'patient.created',
      entity: 'Patient',
      entityId: patient._id,
      after: patient,
    });
  }
  if (input.billing.type === 'medical_aid') {
    patient.set('medicalAid', {
      medicalAidId: input.billing.medicalAidId,
      medicalAidCode: order.billing.medicalAidCode as string,
      memberNo: input.billing.memberNo,
      mainMemberName: input.billing.mainMemberName,
      dependantCode: input.billing.dependantCode,
    });
  }
  await patient.save();

  const before = request.toObject();
  request.set({
    patientId: patient._id,
    patient: input.patient,
    ...order,
    clinicalNotes: input.clinicalNotes,
    urgency: input.urgency,
    requestDate: input.requestDate,
    capturedBy: userId,
    capturedAt: new Date(),
  });
  transition(request, 'CAPTURED', userId);
  await request.save();
  await audit({
    action: 'request.captured',
    entity: 'TestRequest',
    entityId: request._id,
    before,
    after: request,
  });
  return { request, patient };
}

// ─── Test history ───────────────────────────────────────────────────────────

/**
 * Earlier requests for this patient that included any of the given tests, plus a warning for each
 * test ordered again within the lab's repeat window.
 */
export async function testHistory(
  labId: string,
  patientId: string,
  testIds: string[],
  excludeRequestId?: string,
) {
  const lab = await loadLab(labId);
  const windowDays = lab.settings?.repeatTestWarningDays ?? 30;
  const filter: Record<string, unknown> = { patientId, status: { $ne: 'CANCELLED' } };
  if (testIds.length) filter['tests.testId'] = { $in: testIds };
  if (excludeRequestId) filter._id = { $ne: excludeRequestId };
  const requests = await TestRequestModel.find(filter)
    .sort({ requestDate: -1, createdAt: -1 })
    .limit(25)
    .select('requestNo requestDate status tests doctorId')
    .lean();
  const doctors = await DoctorModel.find({ _id: { $in: requests.map((r) => r.doctorId) } })
    .select('name')
    .lean();
  const doctorName = new Map(doctors.map((d) => [String(d._id), d.name]));

  const today = todayInBotswana();
  const since = addDays(today, -windowDays);
  const warnings: {
    testId: string;
    code: string;
    name: string;
    requestNo: string;
    requestDate: string;
    daysAgo: number;
  }[] = [];
  if (windowDays > 0) {
    for (const testId of testIds) {
      const last = requests.find(
        (r) => r.requestDate >= since && r.tests.some((t) => String(t.testId) === testId),
      );
      const test = last?.tests.find((t) => String(t.testId) === testId);
      if (last && test)
        warnings.push({
          testId,
          code: test.code ?? '',
          name: test.name ?? '',
          requestNo: last.requestNo,
          requestDate: last.requestDate,
          daysAgo: daysBetween(last.requestDate, today),
        });
    }
  }

  return {
    windowDays,
    warnings,
    items: requests.map((r) => ({
      _id: r._id,
      requestNo: r.requestNo,
      requestDate: r.requestDate,
      status: r.status,
      doctorName: doctorName.get(String(r.doctorId)),
      tests: r.tests.map((t) => ({
        testId: t.testId,
        code: t.code,
        name: t.name,
        matches: testIds.includes(String(t.testId)),
      })),
    })),
  };
}

// ─── Collection ─────────────────────────────────────────────────────────────

/** Tests on the request that still need a sample (none yet, or only rejected ones). */
export async function testsAwaitingSample(request: TestRequestDoc) {
  const live = await SampleModel.find({
    requestId: request._id,
    status: { $in: ['collected', 'accepted'] },
  })
    .select('tests.testId')
    .lean();
  const covered = new Set(live.flatMap((s) => s.tests.map((t) => String(t.testId))));
  return request.tests.filter((t) => !covered.has(String(t.testId)));
}

/**
 * Records the samples taken for a request (or the recollection of rejected ones). Every test still
 * awaiting a sample must be in exactly one sample. Each sample gets a unique ID for its label.
 */
export async function collectSamples(
  labId: string,
  userId: string,
  requestId: string,
  input: CollectionInput,
) {
  const lab = await loadLab(labId);
  const request = await loadRequest(requestId);
  if (!['CAPTURED', 'REJECTED'].includes(request.status))
    throw conflict(
      `Samples can only be collected for a captured request (this one is "${REQUEST_STATUS_LABELS[request.status as RequestStatus]}")`,
    );

  if (!request.patientId) throw conflict('Capture the patient before collecting samples');
  const awaiting = await testsAwaitingSample(request);
  const awaitingIds = new Set(awaiting.map((t) => String(t.testId)));
  const seen = new Set<string>();
  input.samples.forEach((s, i) => {
    for (const id of s.testIds) {
      if (!awaitingIds.has(id))
        throw fieldError(`samples.${i}.testIds`, 'A test in this sample is not awaiting a sample');
      if (seen.has(id))
        throw fieldError(`samples.${i}.testIds`, 'Each test can only be in one sample');
      seen.add(id);
    }
  });
  const missing = awaiting.filter((t) => !seen.has(String(t.testId)));
  if (missing.length)
    throw fieldError('samples', `No sample for: ${missing.map((t) => t.name).join(', ')}`);

  const rejected =
    request.status === 'REJECTED'
      ? await SampleModel.find({ requestId: request._id, status: 'rejected' })
          .select('tests')
          .lean()
      : [];

  const today = todayInBotswana();
  const created: SampleDoc[] = [];
  for (const s of input.samples) {
    const seq = await nextSeq(`sample:${labId}:${today}`);
    const tests = awaiting.filter((t) => s.testIds.includes(String(t.testId)));
    created.push(
      await SampleModel.create({
        sampleId: `${lab.code}-${yymmdd(today)}-${String(seq).padStart(4, '0')}`,
        requestId: request._id,
        patientId: request.patientId,
        sampleType: s.sampleType,
        name: s.name,
        container: s.container,
        volume: s.volume,
        volumeUnit: s.volumeUnit,
        tests,
        collectedBy: userId,
        replaces: rejected
          .filter((r) => r.tests.some((t) => s.testIds.includes(String(t.testId))))
          .map((r) => r._id),
      }),
    );
  }

  transition(
    request,
    'COLLECTED',
    userId,
    `${created.length} sample(s): ${created.map((s) => s.sampleId).join(', ')}${input.note ? ` · ${input.note}` : ''}`,
  );
  await request.save();
  await audit({
    action: request.statusHistory.some((h) => h.status === 'REJECTED')
      ? 'samples.recollected'
      : 'samples.collected',
    entity: 'TestRequest',
    entityId: request._id,
    meta: { sampleIds: created.map((s) => s.sampleId) },
  });
  return { request, samples: created };
}

// ─── Reception ──────────────────────────────────────────────────────────────

/**
 * Records the reception checks for every sample waiting at reception. If all are accepted the
 * request is RECEIVED; if any is rejected it becomes REJECTED and the doctor is told why.
 */
export async function receiveSamples(
  labId: string,
  userId: string,
  requestId: string,
  input: ReceptionInput,
) {
  const lab = await loadLab(labId);
  const request = await loadRequest(requestId);
  if (request.status !== 'COLLECTED')
    throw conflict('There are no samples waiting at reception for this request');

  const pending = await SampleModel.find({ requestId: request._id, status: 'collected' });
  const decided = new Set(input.samples.map((d) => d.sampleId));
  const unknown = input.samples.find((d) => !pending.some((p) => String(p._id) === d.sampleId));
  if (unknown) throw badRequest('A sample in this list is not waiting at reception');
  const undecided = pending.filter((p) => !decided.has(String(p._id)));
  if (undecided.length)
    throw badRequest(`Check every sample: ${undecided.map((s) => s.sampleId).join(', ')} not done`);

  const now = new Date();
  for (const d of input.samples) {
    const sample = pending.find((p) => String(p._id) === d.sampleId)!;
    sample.status = d.decision;
    sample.set('reception', {
      receivedAt: now,
      receivedBy: userId,
      labelOk: d.labelOk,
      checks: d.checks,
      reason: d.reason,
    });
    await sample.save();
  }

  const rejected = pending.filter((s) => s.status === 'rejected');
  if (rejected.length) {
    const summary = rejected.map((s) => `${s.sampleId}: ${s.reception?.reason}`).join('; ');
    transition(request, 'REJECTED', userId, summary);
    await request.save();
    const patientName = fullName(request.patient ?? {}) || 'the patient';
    await notifyDoctor(request, {
      type: 'sample.rejected',
      title: `Sample rejected: ${request.requestNo}`,
      body: `${lab.name} needs a new sample for ${patientName}. ${summary}`,
      email: samplesRejectedEmail({
        labName: lab.name,
        requestNo: request.requestNo,
        patientName,
        rejected: rejected.map((s) => ({
          sampleId: s.sampleId,
          name: s.name,
          reason: [
            s.reception?.reason,
            s.reception?.checks?.length
              ? `(${s.reception.checks.map((c) => QUALITY_CHECK_LABELS[c as keyof typeof QUALITY_CHECK_LABELS]).join(', ')})`
              : '',
          ]
            .filter(Boolean)
            .join(' '),
        })),
        link: `/doctor/requests/${request._id}`,
      }),
    });
  } else {
    transition(request, 'RECEIVED', userId);
    await request.save();
  }
  await audit({
    action: 'samples.received',
    entity: 'TestRequest',
    entityId: request._id,
    meta: {
      decisions: input.samples.map((d) => ({
        sampleId: pending.find((p) => String(p._id) === d.sampleId)!.sampleId,
        decision: d.decision,
        checks: d.checks,
        reason: d.reason,
      })),
    },
  });
  return { request, samples: pending };
}

// ─── Cancel ─────────────────────────────────────────────────────────────────

export async function cancelRequest(
  labId: string,
  userId: string,
  requestId: string,
  reason: string,
) {
  const lab = await loadLab(labId);
  const request = await loadRequest(requestId);
  transition(request, 'CANCELLED', userId, reason);
  request.cancelReason = reason;
  await request.save();
  await audit({
    action: 'request.cancelled',
    entity: 'TestRequest',
    entityId: request._id,
    meta: { reason },
  });
  await notifyDoctor(request, {
    type: 'request.cancelled',
    title: `Request ${request.requestNo} cancelled`,
    body: `${lab.name}: ${reason}`,
    email: requestCancelledEmail({
      labName: lab.name,
      requestNo: request.requestNo,
      reason,
      link: `/doctor/requests/${request._id}`,
    }),
  });
  return request;
}
