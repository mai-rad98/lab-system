import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays, todayInBotswana } from '@lab/shared';
import { runAsLab } from '../lib/context';
import { testOutbox } from '../lib/mailer';
import { app, as, type Client } from '../test/api';
import { createLab, createUser, tokenFromEmail } from '../test/helpers';
import { DepartmentModel } from './departments/department.model';
import { MedicalAidModel } from './medicalAids/medicalAid.models';
import { importIcd10, importTariffs } from './reference/reference.import';
import { TestRequestModel } from './requests/request.model';
import { TestModel } from './tests/test.model';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

let labA: string;
let admin: Client;
let adminB: Client;
let doctor: Client;
let doctorToken: string;
let fbc: string;
let ue: string;
let pus: string;
let bpomas: string;

const patient = {
  firstName: 'Kamerah',
  lastName: 'Vanessa',
  dateOfBirth: '2002-01-02',
  sex: 'F',
  omang: '123425678',
  phone: '77957189',
};

async function seedLab(labId: string) {
  return runAsLab(labId, async () => {
    const [haem, micro] = await DepartmentModel.insertMany([
      { name: 'Haematology', code: 'HAEM', priority: 0 },
      { name: 'Microbiology', code: 'MICRO', priority: 1 },
    ]);
    const field = { key: 'x', name: 'X', type: 'numeric' };
    const base = {
      tariffCodes: ['3755'],
      turnaroundHours: 4,
      cashPrice: 100,
      resultFields: [field],
    };
    const [a, b, c] = await TestModel.insertMany([
      {
        ...base,
        name: 'Full Blood Count',
        code: 'FBC',
        departmentId: haem!._id,
        sampleType: 'Whole blood (EDTA)',
        minVolumeMl: 2,
      },
      {
        ...base,
        name: 'Urea & Electrolytes',
        code: 'UE',
        departmentId: haem!._id,
        sampleType: 'Serum',
      },
      {
        ...base,
        name: 'Pus Swab Culture',
        code: 'PUS',
        departmentId: micro!._id,
        sampleType: 'Swab',
      },
    ]);
    const aid = await MedicalAidModel.create({
      code: 'BPOMAS',
      name: 'BPOMAS',
      copay: { type: 'percent', value: 10 },
    });
    return { fbc: String(a!._id), ue: String(b!._id), pus: String(c!._id), aid: String(aid._id) };
  });
}

const capture = (over: Record<string, unknown> = {}) => ({
  patient,
  billing: { type: 'medical_aid', medicalAidId: bpomas, memberNo: 'BP123' },
  testIds: [fbc, ue, pus],
  icd10Codes: ['I10'],
  urgency: 'routine',
  requestDate: todayInBotswana(),
  ...over,
});

async function electronic(testIds = [fbc, ue, pus]) {
  const res = await doctor.post('/api/doctor/requests', {
    labId: labA,
    patient,
    billing: { type: 'medical_aid', medicalAidId: bpomas, memberNo: 'BP123' },
    testIds,
    icd10Codes: ['I10'],
  });
  expect(res.status).toBe(201);
  return res.body.request._id as string;
}

async function scanned() {
  const res = await request(app)
    .post('/api/doctor/requests/scan')
    .set('Authorization', doctorToken)
    .field('labId', labA)
    .field('patientName', 'K Vanessa')
    .attach('file', PDF, 'form.pdf');
  expect(res.status).toBe(201);
  return res.body.request._id as string;
}

const samplesFor = (ids: { fbc?: boolean; ue?: boolean; pus?: boolean }) =>
  [
    ids.fbc && {
      sampleType: 'Whole blood (EDTA)',
      name: 'EDTA blood',
      volume: 3,
      volumeUnit: 'mL',
      testIds: [fbc],
    },
    ids.ue && {
      sampleType: 'Serum',
      name: 'Serum (SST)',
      volume: 5,
      volumeUnit: 'mL',
      testIds: [ue],
    },
    ids.pus && {
      sampleType: 'Swab',
      name: 'Wound swab',
      volume: 1,
      volumeUnit: 'swab',
      testIds: [pus],
    },
  ].filter(Boolean);

beforeAll(async () => {
  await importTariffs('id,code,description,base_price\n1,3755,Full Blood Count,113.00\n');
  await importIcd10(
    'id,code,description,is_billable\n1,I10,Essential (primary) hypertension,True\n',
  );
  labA = String((await createLab('KWL'))._id);
  const labB = String((await createLab('GAB'))._id);
  const a = await createUser('LAB_ADMIN', { labId: labA });
  const b = await createUser('LAB_ADMIN', { labId: labB });
  [admin, adminB] = await Promise.all([as(a.email), as(b.email)]);
  ({ fbc, ue, pus, aid: bpomas } = await seedLab(labA));

  testOutbox.length = 0;
  await admin.post('/api/doctors', {
    name: 'Dr Intake',
    email: 'intake@clinic.test',
    phone: '71113333',
    clinic: 'Clinic',
    practiceName: 'Practice',
  });
  const token = tokenFromEmail(testOutbox[0]!.html);
  await request(app).post('/api/auth/accept-invite').send({ token, password: 'Doctor12345' });
  doctor = await as('intake@clinic.test', 'Doctor12345');
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: 'intake@clinic.test', password: 'Doctor12345' });
  doctorToken = `Bearer ${login.body.accessToken}`;
});

beforeEach(() => {
  testOutbox.length = 0;
});

describe('capture', () => {
  let requestId: string;
  let patientId: string;

  it('confirms an electronic request and creates the patient', async () => {
    requestId = await electronic();
    const res = await admin.post(`/api/requests/${requestId}/capture`, capture());
    expect(res.status).toBe(200);
    expect(res.body.request.status).toBe('CAPTURED');
    expect(res.body.patient).toMatchObject({
      patientNo: 'KWL-P000001',
      phone: '+26777957189',
      medicalAid: { medicalAidCode: 'BPOMAS', memberNo: 'BP123' },
    });
    patientId = res.body.patient._id;
    expect(res.body.request.patientId).toBe(patientId);
  });

  it('refuses to capture the same request twice', async () => {
    expect((await admin.post(`/api/requests/${requestId}/capture`, capture())).status).toBe(409);
  });

  it('finds the existing patient by Omang, by surname + date of birth and by phone', async () => {
    const byOmang = await admin.get('/api/patients/match?omang=123425678');
    expect(byOmang.body.items).toHaveLength(1);
    expect(byOmang.body.items[0].matchedOn).toEqual(['omang']);
    const byName = await admin.get(
      '/api/patients/match?lastName=vanessa&dateOfBirth=2002-01-02&phone=+267 7795 7189',
    );
    expect(byName.body.items[0].matchedOn).toEqual(['name_dob', 'phone']);
    expect((await adminB.get('/api/patients/match?omang=123425678')).body.items).toEqual([]);
  });

  it('refuses a new patient whose Omang already exists, then links the existing one', async () => {
    const scanId = await scanned();
    const dup = await admin.post(`/api/requests/${scanId}/capture`, capture({ testIds: [fbc] }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.details[0]).toMatchObject({ path: 'patient.omang', patientId });

    const ok = await admin.post(
      `/api/requests/${scanId}/capture`,
      capture({ patientId, testIds: [fbc], patient: { ...patient, phone: '71230000' } }),
    );
    expect(ok.status).toBe(200);
    expect(ok.body.patient).toMatchObject({ _id: patientId, phone: '+26771230000' });
    expect(ok.body.request.statusHistory.map((h: { status: string }) => h.status)).toEqual([
      'SUBMITTED',
      'PENDING_CAPTURE',
      'CAPTURED',
    ]);
  });

  it('applies the medical aid rules during capture', async () => {
    const scanId = await scanned();
    const res = await admin.post(
      `/api/requests/${scanId}/capture`,
      capture({ patientId, billing: { type: 'medical_aid', medicalAidId: bpomas } }),
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('billing.memberNo');
    const future = await admin.post(
      `/api/requests/${scanId}/capture`,
      capture({ patientId, requestDate: addDays(todayInBotswana(), 2) }),
    );
    expect(future.status).toBe(400);
  });

  it('shows earlier requests with the same tests and warns about repeats', async () => {
    const res = await admin.get(
      `/api/patients/${patientId}/test-history?testIds=${fbc},${pus}&excludeRequestId=${requestId}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.windowDays).toBe(30);
    // only the second (scanned) request remains, and it had FBC only
    expect(res.body.items).toHaveLength(1);
    expect(res.body.warnings).toEqual([expect.objectContaining({ code: 'FBC', daysAgo: 0 })]);
    expect((await adminB.get(`/api/patients/${patientId}/test-history`)).status).toBe(404);
  });

  it('lists, shows and edits patients with their request history', async () => {
    const list = await admin.get('/api/patients?q=kamerah vanessa');
    expect(list.body.total).toBe(1);
    const detail = await admin.get(`/api/patients/${patientId}`);
    expect(detail.body.requests).toHaveLength(2);
    expect(detail.body.requests[0].doctorName).toBe('Dr Intake');
    const edit = await admin.put(`/api/patients/${patientId}`, { ...patient, email: 'k@v.test' });
    expect(edit.status).toBe(200);
    expect(edit.body.patient.email).toBe('k@v.test');
    expect((await adminB.get(`/api/patients/${patientId}`)).status).toBe(404);
  });
});

describe('collection and reception', () => {
  let requestId: string;
  let sampleIds: string[];

  beforeAll(async () => {
    requestId = await electronic();
    const pts = await admin.get('/api/patients/match?omang=123425678');
    await admin.post(
      `/api/requests/${requestId}/capture`,
      capture({ patientId: pts.body.items[0]._id }),
    );
  });

  it('requires every test to be in exactly one sample', async () => {
    const missing = await admin.post(`/api/requests/${requestId}/collect`, {
      samples: samplesFor({ fbc: true, ue: true }),
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.message).toContain('Pus Swab Culture');
    const twice = await admin.post(`/api/requests/${requestId}/collect`, {
      samples: [...samplesFor({ fbc: true, ue: true, pus: true }), samplesFor({ fbc: true })[0]],
    });
    expect(twice.status).toBe(400);
  });

  it('creates samples with unique IDs and moves the request to COLLECTED', async () => {
    const res = await admin.post(`/api/requests/${requestId}/collect`, {
      samples: samplesFor({ fbc: true, ue: true, pus: true }),
    });
    expect(res.status).toBe(201);
    expect(res.body.request.status).toBe('COLLECTED');
    const codes = res.body.samples.map((s: { sampleId: string }) => s.sampleId);
    expect(codes).toHaveLength(3);
    expect(new Set(codes).size).toBe(3);
    expect(codes[0]).toMatch(/^KWL-\d{6}-\d{4}$/);
    sampleIds = res.body.samples.map((s: { _id: string }) => s._id);

    const lookup = await admin.get(`/api/samples/code/${codes[0].toLowerCase()}`);
    expect(lookup.body.sample.requestId).toBe(requestId);
    expect((await adminB.get(`/api/samples/code/${codes[0]}`)).status).toBe(404);
    const queue = await admin.get('/api/samples?status=collected');
    expect(queue.body.total).toBe(3);
  });

  it('requires a decision for every sample, and a reason for a rejection', async () => {
    const partial = await admin.post(`/api/requests/${requestId}/receive`, {
      samples: [{ sampleId: sampleIds[0], labelOk: true, decision: 'accepted' }],
    });
    expect(partial.status).toBe(400);
    const noReason = await admin.post(`/api/requests/${requestId}/receive`, {
      samples: [{ sampleId: sampleIds[0], labelOk: true, decision: 'rejected' }],
    });
    expect(noReason.status).toBe(400);
    const badLabel = await admin.post(`/api/requests/${requestId}/receive`, {
      samples: [{ sampleId: sampleIds[0], labelOk: false, decision: 'accepted' }],
    });
    expect(badLabel.body.error.details[0].path).toBe('samples.0.labelOk');
  });

  it('a rejected sample notifies the doctor and only that test needs recollection', async () => {
    const res = await admin.post(`/api/requests/${requestId}/receive`, {
      samples: [
        { sampleId: sampleIds[0], labelOk: true, decision: 'accepted', checks: ['lipaemic'] },
        {
          sampleId: sampleIds[1],
          labelOk: true,
          decision: 'rejected',
          checks: ['haemolysed'],
          reason: 'Sample haemolysed',
        },
        { sampleId: sampleIds[2], labelOk: true, decision: 'accepted' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.request.status).toBe('REJECTED');
    expect(testOutbox.map((m) => m.to)).toEqual(['intake@clinic.test']);
    expect(testOutbox[0]!.subject).toContain('recollection needed');
    expect(testOutbox[0]!.text).toContain('Sample haemolysed');
    const notes = await doctor.get('/api/notifications');
    expect(notes.body.items[0]).toMatchObject({ type: 'sample.rejected' });

    const detail = await admin.get(`/api/requests/${requestId}`);
    expect(detail.body.testsAwaitingSample.map((t: { code: string }) => t.code)).toEqual(['UE']);
    const doc = await doctor.get(`/api/doctor/requests/${requestId}`);
    expect(
      doc.body.samples.find((s: { status: string }) => s.status === 'rejected').reception.reason,
    ).toBe('Sample haemolysed');
  });

  it('recollects the rejected sample, then receives it', async () => {
    const wrong = await admin.post(`/api/requests/${requestId}/collect`, {
      samples: samplesFor({ fbc: true, ue: true }),
    });
    expect(wrong.status).toBe(400);
    const res = await admin.post(`/api/requests/${requestId}/collect`, {
      samples: samplesFor({ ue: true }),
    });
    expect(res.status).toBe(201);
    expect(res.body.samples[0].replaces).toEqual([sampleIds[1]]);
    const recv = await admin.post(`/api/requests/${requestId}/receive`, {
      samples: [{ sampleId: res.body.samples[0]._id, labelOk: true, decision: 'accepted' }],
    });
    expect(recv.status).toBe(200);
    expect(recv.body.request.status).toBe('RECEIVED');
    expect(testOutbox).toHaveLength(0);
  });

  it('cannot cancel a received request', async () => {
    expect(
      (await admin.post(`/api/requests/${requestId}/cancel`, { reason: 'Duplicate' })).status,
    ).toBe(409);
  });
});

describe('queues and cancellation', () => {
  it('counts requests per work queue', async () => {
    const res = await admin.get('/api/requests?status=TO_CAPTURE');
    expect(res.body.counts).toEqual({
      TO_CAPTURE: res.body.total,
      TO_COLLECT: expect.any(Number),
      TO_RECEIVE: expect.any(Number),
    });
    const captured = await runAsLab(labA, () =>
      TestRequestModel.findOne({ patientId: { $ne: null } }).lean(),
    );
    expect(captured).toBeTruthy();
    if (captured) {
      const byPatient = await admin.get(`/api/requests?patientId=${captured.patientId}&status=ALL`);
      expect(byPatient.status).toBe(400); // ALL is a UI value, not an API status
      const ok = await admin.get(`/api/requests?patientId=${captured.patientId}`);
      expect(
        ok.body.items.every(
          (r: { patientId: string }) => r.patientId === String(captured.patientId),
        ),
      ).toBe(true);
    }
  });

  it('cancels an uncaptured request and tells the doctor why', async () => {
    const id = await electronic([fbc]);
    const res = await admin.post(`/api/requests/${id}/cancel`, {
      reason: 'Patient did not come in',
    });
    expect(res.status).toBe(200);
    expect(res.body.request).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'Patient did not come in',
    });
    expect(testOutbox.at(-1)!.subject).toContain('cancelled');
    expect((await admin.post(`/api/requests/${id}/capture`, capture())).status).toBe(409);
    expect((await adminB.post(`/api/requests/${id}/cancel`, { reason: 'x y z' })).status).toBe(404);
  });

  it('serves the lab catalogue for capture', async () => {
    const res = await admin.get('/api/requests/catalogue');
    expect(res.body.tests.map((t: { code: string }) => t.code)).toEqual(['FBC', 'PUS', 'UE']);
    expect(res.body.tests[0].minVolumeMl).toBe(2);
  });
});
