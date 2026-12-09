import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../config/env';
import { runAsLab } from '../lib/context';
import { testOutbox } from '../lib/mailer';
import { app, as, type Client } from '../test/api';
import { createLab, createUser, tokenFromEmail } from '../test/helpers';
import { DepartmentModel } from './departments/department.model';
import { FileModel } from './files/file.model';
import { MedicalAidModel } from './medicalAids/medicalAid.models';
import { importIcd10, importTariffs } from './reference/reference.import';
import { TestModel } from './tests/test.model';

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
);

let labA: string;
let labB: string;
let adminA: Client;
let adminB: Client;
let adminAEmail: string;
let fbcId: string;
let inactiveTestId: string;
let bpomasId: string;
let testInB: string;

async function seedLab(labId: string) {
  return runAsLab(labId, async () => {
    const [haem] = await DepartmentModel.insertMany([
      { name: 'Haematology', code: 'HAEM', priority: 0 },
    ]);
    const field = { key: 'hb', name: 'Hb', type: 'numeric' };
    const [fbc, old] = await TestModel.insertMany([
      {
        name: 'Full Blood Count',
        code: 'FBC',
        departmentId: haem!._id,
        tariffCodes: ['3755'],
        sampleType: 'Whole blood (EDTA)',
        turnaroundHours: 4,
        cashPrice: 113,
        resultFields: [field],
      },
      {
        name: 'Old Test',
        code: 'OLD',
        departmentId: haem!._id,
        tariffCodes: ['3755'],
        sampleType: 'Serum',
        turnaroundHours: 4,
        cashPrice: 10,
        resultFields: [field],
        active: false,
      },
    ]);
    const aid = await MedicalAidModel.create({
      code: 'BPOMAS',
      name: 'BPOMAS',
      copay: { type: 'percent', value: 10 },
    });
    return { fbc: String(fbc!._id), old: String(old!._id), aid: String(aid._id) };
  });
}

const patient = () => ({
  firstName: 'Kamerah',
  lastName: 'Vanessa',
  dateOfBirth: '2002-01-02',
  sex: 'F',
  omang: '123425678',
  phone: '77957189',
  address: 'Molepolole',
});

beforeAll(async () => {
  await importTariffs('id,code,description,base_price\n1,3755,Full Blood Count,113.00\n');
  await importIcd10(
    'id,code,description,is_billable\n1,I10,Essential (primary) hypertension,True\n2,D64.9,"Anaemia, unspecified",True\n',
  );
  labA = String((await createLab('KWL'))._id);
  labB = String((await createLab('GAB'))._id);
  const a = await createUser('LAB_ADMIN', { labId: labA });
  adminAEmail = a.email;
  const b = await createUser('LAB_ADMIN', { labId: labB });
  [adminA, adminB] = await Promise.all([as(a.email), as(b.email)]);
  const seededA = await seedLab(labA);
  fbcId = seededA.fbc;
  inactiveTestId = seededA.old;
  bpomasId = seededA.aid;
  testInB = (await seedLab(labB)).fbc;
});

beforeEach(() => {
  testOutbox.length = 0;
});

const smith = {
  name: 'Dr M. Smith',
  email: 'smith@clinic.test',
  phone: '71112222',
  clinic: 'Molepolole Clinic',
  practiceName: 'Smith Family Practice',
  practiceNumbers: [{ medicalAidCode: 'BPOMAS', number: '344344' }],
};

describe('doctor registration', () => {
  let smithId: string;

  it('registers a new doctor and emails an invite', async () => {
    const res = await adminA.post('/api/doctors', smith);
    expect(res.status).toBe(201);
    expect(res.body.outcome).toBe('invited');
    expect(res.body.doctor).toMatchObject({
      name: 'Dr M. Smith',
      phone: '+26771112222',
      linkStatus: 'active',
      accountStatus: 'invited',
    });
    smithId = res.body.doctor._id;
    expect(testOutbox.map((m) => m.to)).toEqual(['smith@clinic.test']);
  });

  it('lets the registering lab correct details before the doctor activates', async () => {
    const res = await adminA.put(`/api/doctors/${smithId}`, {
      ...smith,
      clinic: 'Molepolole Main Clinic',
    });
    expect(res.status).toBe(200);
    expect(res.body.doctor.clinic).toBe('Molepolole Main Clinic');
  });

  it('rejects registering the same doctor twice at one lab', async () => {
    expect((await adminA.post('/api/doctors', smith)).status).toBe(409);
  });

  it('rejects a different email with the same phone as a possible duplicate', async () => {
    const res = await adminA.post('/api/doctors', { ...smith, email: 'other@clinic.test' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('s****@clinic.test');
  });

  it('rejects an email that belongs to lab staff', async () => {
    expect(
      (await adminA.post('/api/doctors', { ...smith, email: adminAEmail, phone: '71119999' }))
        .status,
    ).toBe(409);
  });

  it('does not show the doctor to other labs', async () => {
    expect((await adminB.get(`/api/doctors/${smithId}`)).status).toBe(404);
    expect((await adminB.get('/api/doctors')).body.items).toEqual([]);
  });

  it('doctor activates the account; the lab can no longer edit their profile', async () => {
    expect((await adminA.post(`/api/doctors/${smithId}/resend-invite`)).status).toBe(200);
    const token = tokenFromEmail(testOutbox[0]!.html);
    const accepted = await request(app)
      .post('/api/auth/accept-invite')
      .send({ token, password: 'Doctor12345' });
    expect(accepted.body.user.role).toBe('DOCTOR');
    expect((await adminA.put(`/api/doctors/${smithId}`, smith)).status).toBe(403);
    expect((await adminA.post(`/api/doctors/${smithId}/resend-invite`)).status).toBe(400);
  });

  it('a second lab registering the same email links the existing doctor', async () => {
    const res = await adminB.post('/api/doctors', { ...smith, phone: '71112222' });
    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('linked');
    expect(res.body.doctor.otherLabs).toBe(1);
    expect(testOutbox.map((m) => m.subject)).toEqual([expect.stringMatching(/has added you/)]);
    const doctor = await as('smith@clinic.test', 'Doctor12345');
    const notes = await doctor.get('/api/notifications');
    expect(notes.body.unread).toBe(1);
    expect(notes.body.items[0].type).toBe('doctor.linked');
  });

  it('the doctor sees both labs and can edit their own profile', async () => {
    const doctor = await as('smith@clinic.test', 'Doctor12345');
    const me = await doctor.get('/api/doctor/me');
    expect(me.body.doctor.labs.map((l: { code: string }) => l.code).sort()).toEqual(['GAB', 'KWL']);
    const upd = await doctor.put('/api/doctor/me', { ...smith, hpcbNumber: 'HPCB-123' });
    expect(upd.body.doctor.hpcbNumber).toBe('HPCB-123');
  });
});

describe('ordering', () => {
  let doctor: Client;
  let doctorUserEmail: string;

  beforeAll(async () => {
    doctor = await as('smith@clinic.test', 'Doctor12345');
    doctorUserEmail = 'smith@clinic.test';
  });

  const electronic = () => ({
    labId: labA,
    patient: patient(),
    billing: {
      type: 'medical_aid',
      medicalAidId: bpomasId,
      memberNo: '5677657',
      mainMemberName: 'Kamera Vanessa',
    },
    testIds: [fbcId],
    icd10Codes: ['i10'],
    clinicalNotes: 'Hypertension follow-up',
    urgency: 'urgent',
  });

  it('shows the lab catalogue to linked doctors only', async () => {
    const cat = await doctor.get(`/api/doctor/labs/${labA}/catalogue`);
    expect(cat.status).toBe(200);
    expect(cat.body.tests.map((t: { code: string }) => t.code)).toEqual(['FBC']); // inactive test hidden
    expect(cat.body.medicalAids.map((m: { code: string }) => m.code)).toEqual(['BPOMAS']);
    const labC = String((await createLab('LBC'))._id);
    expect((await doctor.get(`/api/doctor/labs/${labC}/catalogue`)).status).toBe(403);
  });

  it('creates an electronic request and notifies the lab admins in-app and by email', async () => {
    const res = await doctor.post('/api/doctor/requests', electronic());
    expect(res.status).toBe(201);
    const r = res.body.request;
    expect(r.requestNo).toMatch(/^KWL-R\d{6}-001$/);
    expect(r).toMatchObject({ status: 'SUBMITTED', source: 'electronic', urgency: 'urgent' });
    expect(r.tests).toEqual([expect.objectContaining({ code: 'FBC', name: 'Full Blood Count' })]);
    expect(r.icd10Codes).toEqual([
      { code: 'I10', description: 'Essential (primary) hypertension' },
    ]);
    expect(r.billing).toMatchObject({
      type: 'medical_aid',
      medicalAidCode: 'BPOMAS',
      memberNo: '5677657',
    });
    expect(r.patient.phone).toBe('+26777957189');

    expect(testOutbox.map((m) => m.to)).toEqual([adminAEmail]);
    expect(testOutbox[0]!.subject).toMatch(
      /^URGENT: New test request KWL-R\d{6}-001 from Dr M. Smith/,
    );
    const notes = await adminA.get('/api/notifications?unread=true');
    expect(notes.body.items[0]).toMatchObject({
      type: 'request.new',
      link: `/lab/requests/${r._id}`,
    });

    const second = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      urgency: 'routine',
    });
    expect(second.body.request.requestNo).toMatch(/-002$/);
  });

  it('enforces medical aid rules, ICD-10 codes and the lab catalogue', async () => {
    const noMember = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      billing: { type: 'medical_aid', medicalAidId: bpomasId },
    });
    expect(noMember.status).toBe(400);
    expect(noMember.body.error.details[0].path).toBe('billing.memberNo');

    const noIcd = await doctor.post('/api/doctor/requests', { ...electronic(), icd10Codes: [] });
    expect(noIcd.body.error.details[0].path).toBe('icd10Codes');

    const badIcd = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      icd10Codes: ['ZZZ.9'],
    });
    expect(badIcd.body.error.message).toMatch(/ZZZ.9/);

    expect(
      (await doctor.post('/api/doctor/requests', { ...electronic(), testIds: [testInB] })).status,
    ).toBe(400);
    expect(
      (await doctor.post('/api/doctor/requests', { ...electronic(), testIds: [inactiveTestId] }))
        .status,
    ).toBe(400);

    const cash = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      billing: { type: 'cash' },
      icd10Codes: [],
    });
    expect(cash.status).toBe(201);
  });

  it('validates the patient', async () => {
    const wrongSex = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      patient: { ...patient(), sex: 'M' },
    });
    expect(wrongSex.status).toBe(400);
    expect(wrongSex.body.error.details[0].path).toBe('patient.omang');
    const future = await doctor.post('/api/doctor/requests', {
      ...electronic(),
      patient: { ...patient(), dateOfBirth: '2099-01-01' },
    });
    expect(future.status).toBe(400);
  });

  it('accepts a scanned form, stores it encrypted and serves it only to the right people', async () => {
    const res = await doctor.upload(
      '/api/doctor/requests/scan',
      'file',
      PDF.toString('latin1'),
      'request form.pdf',
    );
    expect(res.status).toBe(400); // labId missing

    const ok = await request(app)
      .post('/api/doctor/requests/scan')
      .set('Authorization', await doctorAuth(doctorUserEmail))
      .field('labId', labA)
      .field('patientName', 'Neo Kgosi')
      .attach('file', PDF, 'request form.pdf');
    expect(ok.status).toBe(201);
    expect(ok.body.request).toMatchObject({
      status: 'PENDING_CAPTURE',
      source: 'scanned',
      patientNameHint: 'Neo Kgosi',
    });

    const file = await FileModel.findById(ok.body.request.scannedFileId).lean();
    expect(file).toMatchObject({ mimeType: 'application/pdf', size: PDF.length });
    const raw = await fs.readFile(path.join(path.resolve(env.UPLOADS_DIR), file!.storageKey));
    expect(raw.includes(Buffer.from('%PDF'))).toBe(false); // encrypted at rest

    const asAdmin = await adminA.get(`/api/files/${file!._id}`).buffer(true);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(asAdmin.body).equals(PDF)).toBe(true);
    expect((await doctor.get(`/api/files/${file!._id}`)).status).toBe(200);
    expect((await adminB.get(`/api/files/${file!._id}`)).status).toBe(404);

    const fake = await request(app)
      .post('/api/doctor/requests/scan')
      .set('Authorization', await doctorAuth(doctorUserEmail))
      .field('labId', labA)
      .attach('file', Buffer.from('just text pretending'), 'form.pdf');
    expect(fake.status).toBe(400);
    expect(fake.body.error.message).toMatch(/PDF, JPEG or PNG/);
  });

  it('lists only the doctor’s own requests, across labs', async () => {
    await doctor.post('/api/doctor/requests', {
      ...electronic(),
      labId: labB,
      testIds: [testInB],
      billing: { type: 'cash' },
      icd10Codes: [],
    });
    const list = await doctor.get('/api/doctor/requests');
    expect(list.body.total).toBe(5);
    expect(new Set(list.body.items.map((i: { labName: string }) => i.labName)).size).toBe(2);

    await createUser('DOCTOR', { email: 'nobody@clinic.test' });
    // A doctor user without a profile is refused.
    expect((await (await as('nobody@clinic.test')).get('/api/doctor/requests')).status).toBe(403);
  });

  it('stops orders when the lab deactivates the doctor, without affecting other labs', async () => {
    const id = (await adminA.get('/api/doctors')).body.items[0]._id;
    expect((await adminA.post(`/api/doctors/${id}/deactivate`)).body.doctor.linkStatus).toBe(
      'inactive',
    );
    expect((await doctor.post('/api/doctor/requests', electronic())).status).toBe(403);
    expect(
      (
        await doctor.post('/api/doctor/requests', {
          ...electronic(),
          labId: labB,
          testIds: [testInB],
          billing: { type: 'cash' },
          icd10Codes: [],
        })
      ).status,
    ).toBe(201);
    await adminA.post(`/api/doctors/${id}/reactivate`);
    expect((await doctor.post('/api/doctor/requests', electronic())).status).toBe(201);
  });
});

describe('lab request list and notifications', () => {
  it('shows each lab only its own requests', async () => {
    const a = await adminA.get('/api/requests');
    expect(a.body.items.every((r: { requestNo: string }) => r.requestNo.startsWith('KWL-'))).toBe(
      true,
    );
    expect(a.body.items[0].doctor.name).toBe('Dr M. Smith');
    const open = await adminA.get('/api/requests?status=OPEN&source=scanned');
    expect(open.body.items).toHaveLength(1);
    const detail = await adminA.get(`/api/requests/${open.body.items[0]._id}`);
    expect(detail.body.file.mimeType).toBe('application/pdf');
    expect((await adminB.get(`/api/requests/${open.body.items[0]._id}`)).status).toBe(404);
  });

  it('marks notifications read, one or all, and only the owner’s', async () => {
    const list = await adminA.get('/api/notifications');
    expect(list.body.unread).toBeGreaterThan(1);
    const first = list.body.items[0]._id;
    expect((await adminB.post(`/api/notifications/${first}/read`)).status).toBe(404);
    expect(
      (await adminA.post(`/api/notifications/${first}/read`)).body.notification.readAt,
    ).toBeTruthy();
    await adminA.post('/api/notifications/read-all');
    expect((await adminA.get('/api/notifications')).body.unread).toBe(0);
  });
});

async function doctorAuth(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Doctor12345' });
  return `Bearer ${res.body.accessToken}`;
}
