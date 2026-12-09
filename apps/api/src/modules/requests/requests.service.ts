import crypto from 'node:crypto';
import {
  todayInBotswana,
  type BillingInput,
  type ElectronicRequestInput,
  type ScannedRequestInput,
} from '@lab/shared';
import { runAsLab } from '../../lib/context';
import { nextSeq, yymmdd } from '../../lib/counters';
import { badRequest } from '../../lib/errors';
import { newRequestEmail } from '../../lib/emails';
import { sniffMime, storage } from '../../lib/storage';
import { audit } from '../audit/audit.service';
import type { DoctorDoc } from '../doctors/doctor.model';
import { assertCanOrderFrom } from '../doctors/doctors.service';
import { FileModel } from '../files/file.model';
import { MedicalAidModel } from '../medicalAids/medicalAid.models';
import { labAdminIds, notify } from '../notifications/notifications.service';
import { Icd10CodeModel } from '../reference/reference.models';
import { TestModel } from '../tests/test.model';
import { TestRequestModel, type TestRequestDoc } from './request.model';

const fieldError = (path: string, message: string) => badRequest(message, [{ path, message }]);

async function nextRequestNo(labId: string, labCode: string, date: string) {
  const seq = await nextSeq(`req:${labId}:${date}`);
  return `${labCode}-R${yymmdd(date)}-${String(seq).padStart(3, '0')}`;
}

async function announce(request: TestRequestDoc, doctor: DoctorDoc, labName: string) {
  const labId = String(request.labId);
  const link = `/lab/requests/${request._id}`;
  const urgent = request.urgency === 'urgent';
  await notify({
    userIds: await labAdminIds(labId),
    labId,
    type: 'request.new',
    title: `${urgent ? 'URGENT: ' : ''}New request ${request.requestNo}`,
    body: `${doctor.name} sent ${request.source === 'scanned' ? 'a scanned form' : 'an electronic request'}${request.patient?.lastName ? ` for ${request.patient.firstName} ${request.patient.lastName}` : request.patientNameHint ? ` for ${request.patientNameHint}` : ''}.`,
    link,
    email: newRequestEmail({
      labName,
      requestNo: request.requestNo,
      doctorName: doctor.name,
      source: request.source,
      urgent,
      link,
    }),
  });
}

export interface OrderInput {
  testIds: string[];
  icd10Codes: string[];
  billing: BillingInput;
}

/**
 * Checks an order against the current lab's catalogue, medical aid rules and the ICD-10 list, and
 * returns the snapshots stored on the request. Must run inside the lab's context.
 */
export async function resolveOrder(input: OrderInput) {
  const icd = await Icd10CodeModel.find({ code: { $in: input.icd10Codes } }).lean();
  const unknownIcd = input.icd10Codes.filter((c) => !icd.some((i) => i.code === c));
  if (unknownIcd.length)
    throw fieldError('icd10Codes', `Unknown ICD-10 code(s): ${unknownIcd.join(', ')}`);

  const tests = await TestModel.find({ _id: { $in: input.testIds }, active: true }).lean();
  if (tests.length !== new Set(input.testIds).size)
    throw fieldError('testIds', 'Some tests are not available at this lab');

  let billing: Record<string, unknown> = { type: 'cash' };
  if (input.billing.type === 'medical_aid') {
    const aid = await MedicalAidModel.findOne({
      _id: input.billing.medicalAidId,
      active: true,
    }).lean();
    if (!aid) throw fieldError('billing.medicalAidId', 'This lab does not accept that medical aid');
    if (aid.requiresMemberNo && !input.billing.memberNo)
      throw fieldError('billing.memberNo', `${aid.code} requires the membership number`);
    if (aid.requiresIcd10 && !input.icd10Codes.length)
      throw fieldError('icd10Codes', `${aid.code} requires at least one ICD-10 code`);
    billing = { ...input.billing, medicalAidCode: aid.code, medicalAidName: aid.name };
  }

  return {
    billing,
    tests: tests.map((t) => ({
      testId: t._id,
      code: t.code,
      name: t.name,
      departmentId: t.departmentId,
    })),
    icd10Codes: input.icd10Codes.map((code) => ({
      code,
      description: icd.find((i) => i.code === code)!.description,
    })),
  };
}

/** Electronic request: validated against the lab's own catalogue, medical aid rules and ICD-10 list. */
export async function createElectronicRequest(
  doctor: DoctorDoc,
  userId: string,
  input: ElectronicRequestInput,
) {
  const lab = await assertCanOrderFrom(doctor, input.labId);

  return runAsLab(input.labId, async () => {
    const order = await resolveOrder(input);
    const requestDate = todayInBotswana();
    const request = await TestRequestModel.create({
      requestNo: await nextRequestNo(input.labId, lab.code, requestDate),
      doctorId: doctor._id,
      source: 'electronic',
      status: 'SUBMITTED',
      urgency: input.urgency,
      requestDate,
      patient: input.patient,
      ...order,
      clinicalNotes: input.clinicalNotes,
      submittedBy: userId,
      statusHistory: [{ status: 'SUBMITTED', by: userId }],
    });
    await audit({
      action: 'request.created',
      entity: 'TestRequest',
      entityId: request._id,
      labId: input.labId,
      after: request,
    });
    await announce(request, doctor, lab.name);
    return request;
  });
}

export const MAX_SCAN_BYTES = 10 * 1024 * 1024;

/** Scanned paper form: the file is checked by content and stored encrypted; lab admins capture it in Phase 4. */
export async function createScannedRequest(
  doctor: DoctorDoc,
  userId: string,
  input: ScannedRequestInput,
  file: { buffer: Buffer; originalname: string },
) {
  const lab = await assertCanOrderFrom(doctor, input.labId);
  const mimeType = sniffMime(file.buffer);
  if (!mimeType) throw badRequest('Upload a PDF, JPEG or PNG file');
  if (file.buffer.length > MAX_SCAN_BYTES) throw badRequest('The file is larger than 10 MB');

  const storageKey = await storage.put(file.buffer);
  const stored = await FileModel.create({
    labId: input.labId,
    uploadedBy: userId,
    storageKey,
    originalName: file.originalname.slice(0, 200),
    mimeType,
    size: file.buffer.length,
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    purpose: 'request_scan',
  });

  return runAsLab(input.labId, async () => {
    const requestDate = todayInBotswana();
    const request = await TestRequestModel.create({
      requestNo: await nextRequestNo(input.labId, lab.code, requestDate),
      doctorId: doctor._id,
      source: 'scanned',
      status: 'PENDING_CAPTURE',
      urgency: input.urgency,
      requestDate,
      patientNameHint: input.patientName,
      note: input.note,
      scannedFileId: stored._id,
      submittedBy: userId,
      statusHistory: [
        { status: 'SUBMITTED', by: userId },
        { status: 'PENDING_CAPTURE', by: userId },
      ],
    });
    await audit({
      action: 'request.created',
      entity: 'TestRequest',
      entityId: request._id,
      labId: input.labId,
      meta: { source: 'scanned', fileId: String(stored._id) },
    });
    await announce(request, doctor, lab.name);
    return request;
  });
}
