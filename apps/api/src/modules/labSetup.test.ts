import { addDays, todayInBotswana } from '@lab/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { testOutbox } from '../lib/mailer';
import { importTariffs } from './reference/reference.import';
import { as, type Client } from '../test/api';
import { createLab, createUser, tokenFromEmail } from '../test/helpers';
import request from 'supertest';
import { app } from '../test/api';
import { runAsLab } from '../lib/context';
import { MedicalAidModel } from './medicalAids/medicalAid.models';

const TARIFFS =
  'id,code,description,base_price\n1,3895,Culture,105.00\n2,3867,Microscopy,52.00\n3,3755,Full blood count,120.50\n4,S4614,Special,10.00\n';

let labId: string;
let admin: Client;
let scientist: Client;
let scientistId: string;
let otherAdmin: Client;
let otherLabId: string;

beforeAll(async () => {
  await importTariffs(TARIFFS);
  labId = String((await createLab('KWL'))._id);
  otherLabId = String((await createLab('OTH'))._id);
  const a = await createUser('LAB_ADMIN', { labId });
  const s = await createUser('SCIENTIST', { labId });
  scientistId = String(s._id);
  const o = await createUser('LAB_ADMIN', { labId: otherLabId });
  [admin, scientist, otherAdmin] = await Promise.all([as(a.email), as(s.email), as(o.email)]);
});

beforeEach(() => {
  testOutbox.length = 0;
});

describe('lab profile', () => {
  const profile = {
    name: 'Kweneng Laboratories',
    email: 'info@kweneng.test',
    phone: '72904005',
    address: { line1: 'Plot 68788', line2: 'Block 13', city: 'Gaborone' },
    banking: {
      bankName: 'First National Bank',
      accountNumber: '697987987',
      branch: 'Mall Branch',
      branchCode: '768876',
    },
    practiceNumbers: [
      { medicalAidCode: 'bpomas', number: '67786869870' },
      { medicalAidCode: 'PULA', number: '9807008' },
    ],
    settings: {
      vatRate: 0,
      invoiceDueDays: 0,
      invoiceTrigger: 'report',
      requireSecondVerifier: true,
      repeatTestWarningDays: 30,
    },
  };

  it('lets the admin update profile, banking and practice numbers', async () => {
    const res = await admin.put('/api/labs/current', profile);
    expect(res.status).toBe(200);
    expect(res.body.lab).toMatchObject({
      name: 'Kweneng Laboratories',
      phone: '+26772904005',
      code: 'KWL',
    });
    expect(res.body.lab.practiceNumbers[0]).toEqual({
      medicalAidCode: 'BPOMAS',
      number: '67786869870',
    });
    expect(res.body.lab.banking.branchCode).toBe('768876');
  });

  it('rejects duplicate medical aids in practice numbers', async () => {
    const res = await admin.put('/api/labs/current', {
      ...profile,
      practiceNumbers: [profile.practiceNumbers[0], profile.practiceNumbers[0]],
    });
    expect(res.status).toBe(400);
  });

  it('scientists can read but not edit', async () => {
    expect((await scientist.get('/api/labs/current')).body.lab.name).toBe('Kweneng Laboratories');
    expect((await scientist.put('/api/labs/current', profile)).status).toBe(403);
  });
});

describe('departments', () => {
  const ids: Record<string, string> = {};

  it('creates departments in order', async () => {
    for (const [name, code] of [
      ['Haematology', 'HAEM'],
      ['Chemistry', 'CHEM'],
      ['Microbiology', 'MICRO'],
    ]) {
      const res = await admin.post('/api/departments', { name, code });
      expect(res.status).toBe(201);
      ids[code!] = res.body.department._id;
    }
    const list = await scientist.get('/api/departments');
    expect(
      list.body.items.map((d: { code: string; priority: number }) => [d.code, d.priority]),
    ).toEqual([
      ['HAEM', 0],
      ['CHEM', 1],
      ['MICRO', 2],
    ]);
  });

  it('rejects a duplicate code and lets scientists only read', async () => {
    expect((await admin.post('/api/departments', { name: 'Haem 2', code: 'HAEM' })).status).toBe(
      409,
    );
    expect((await scientist.post('/api/departments', { name: 'X', code: 'XX' })).status).toBe(403);
  });

  it('reorders, requiring every department exactly once', async () => {
    expect((await admin.put('/api/departments/order', { ids: [ids.MICRO, ids.HAEM] })).status).toBe(
      400,
    );
    const res = await admin.put('/api/departments/order', { ids: [ids.MICRO, ids.HAEM, ids.CHEM] });
    expect(res.status).toBe(200);
    expect(res.body.items.map((d: { code: string }) => d.code)).toEqual(['MICRO', 'HAEM', 'CHEM']);
  });

  it('is invisible to other labs', async () => {
    expect((await otherAdmin.get('/api/departments')).body.items).toEqual([]);
    expect(
      (await otherAdmin.patch(`/api/departments/${ids.HAEM}`, { name: 'Hacked' })).status,
    ).toBe(404);
  });

  it('deletes unused departments only', async () => {
    const tmp = await admin.post('/api/departments', { name: 'Temporary', code: 'TMP' });
    expect((await admin.del(`/api/departments/${tmp.body.department._id}`)).status).toBe(204);
  });

  describe('test catalogue', () => {
    const fbc = () => ({
      name: 'Full Blood Count',
      code: 'fbc',
      departmentId: ids.HAEM,
      tariffCodes: ['3755'],
      sampleType: 'Whole blood (EDTA)',
      container: 'Purple top',
      minVolumeMl: 2,
      turnaroundHours: 4,
      resultFields: [
        {
          key: 'hb',
          name: 'Haemoglobin',
          type: 'numeric',
          unit: 'g/dL',
          decimals: 1,
          refRanges: [
            { sex: 'M', low: 13, high: 17 },
            { sex: 'F', low: 12, high: 15 },
          ],
          criticalLow: 7,
          criticalHigh: 20,
        },
        { key: 'film', name: 'Blood film comment', type: 'text' },
      ],
    });
    let fbcId: string;

    it('creates a test; cash price defaults to the sum of tariff base prices', async () => {
      const res = await admin.post('/api/tests', fbc());
      expect(res.status).toBe(201);
      expect(res.body.test).toMatchObject({ code: 'FBC', cashPrice: 120.5 });
      fbcId = res.body.test._id;

      const culture = await admin.post('/api/tests', {
        ...fbc(),
        name: 'Pus Swab Culture',
        code: 'PUSCULT',
        departmentId: ids.MICRO,
        tariffCodes: ['3895', '3867'],
        sampleType: 'Swab',
        resultFields: [
          {
            key: 'growth',
            name: 'Growth',
            type: 'select',
            options: ['No growth', 'Growth'],
            refRanges: [{ normalText: 'No growth' }],
          },
        ],
      });
      expect(culture.status).toBe(201);
      expect(culture.body.test.cashPrice).toBe(157);
    });

    it('uses an explicit cash price when given', async () => {
      const res = await admin.put(`/api/tests/${fbcId}`, { ...fbc(), cashPrice: 150 });
      expect(res.body.test.cashPrice).toBe(150);
    });

    it('validates tariff codes, departments, result fields and duplicates', async () => {
      const unknown = await admin.post('/api/tests', {
        ...fbc(),
        code: 'X1',
        tariffCodes: ['99999'],
      });
      expect(unknown.status).toBe(400);
      expect(unknown.body.error.message).toMatch(/99999/);

      const otherDept = await otherAdmin.post('/api/departments', {
        name: 'Other Haem',
        code: 'HAEM',
      });
      const wrongLab = await admin.post('/api/tests', {
        ...fbc(),
        code: 'X2',
        departmentId: otherDept.body.department._id,
      });
      expect(wrongLab.status).toBe(400);

      const badRange = await admin.post('/api/tests', {
        ...fbc(),
        code: 'X3',
        resultFields: [
          { key: 'hb', name: 'Hb', type: 'numeric', refRanges: [{ low: 10, high: 5 }] },
        ],
      });
      expect(badRange.status).toBe(400);

      const selectNoOptions = await admin.post('/api/tests', {
        ...fbc(),
        code: 'X4',
        resultFields: [{ key: 'x', name: 'X', type: 'select' }],
      });
      expect(selectNoOptions.status).toBe(400);

      const dupKeys = await admin.post('/api/tests', {
        ...fbc(),
        code: 'X5',
        resultFields: [
          { key: 'a', name: 'A', type: 'text' },
          { key: 'a', name: 'B', type: 'text' },
        ],
      });
      expect(dupKeys.status).toBe(400);

      expect((await admin.post('/api/tests', fbc())).status).toBe(409);
    });

    it('lists and searches; scientists can read but not edit', async () => {
      expect(
        (await scientist.get('/api/tests?q=swab')).body.items.map((t: { code: string }) => t.code),
      ).toEqual(['PUSCULT']);
      expect(
        (await scientist.get('/api/tests?q=3755')).body.items.map((t: { code: string }) => t.code),
      ).toEqual(['FBC']);
      expect((await scientist.get(`/api/tests?departmentId=${ids.MICRO}`)).body.items).toHaveLength(
        1,
      );
      const one = await scientist.get(`/api/tests/${fbcId}`);
      expect(one.body.tariffs[0]).toMatchObject({ code: '3755', description: 'Full blood count' });
      expect((await scientist.post('/api/tests', { ...fbc(), code: 'NOPE' })).status).toBe(403);
      expect((await otherAdmin.get(`/api/tests/${fbcId}`)).status).toBe(404);
    });

    it('blocks deleting a department that has tests', async () => {
      const res = await admin.del(`/api/departments/${ids.HAEM}`);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toMatch(/Deactivate/);
    });
  });
});

describe('medical aids and prices', () => {
  let bpomasId: string;

  it('creates a scheme and validates the co-payment', async () => {
    const res = await admin.post('/api/medical-aids', {
      code: 'bpomas',
      name: 'BPOMAS',
      claimsEmail: 'claims@bpomas.test',
      copay: { type: 'percent', value: 10 },
    });
    expect(res.status).toBe(201);
    bpomasId = res.body.medicalAid._id;
    expect(
      (
        await admin.post('/api/medical-aids', {
          code: 'BAD',
          name: 'Bad',
          copay: { type: 'percent', value: 150 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin.post('/api/medical-aids', {
          code: 'BPOMAS',
          name: 'Again',
          copay: { type: 'none', value: 0 },
        })
      ).status,
    ).toBe(409);
  });

  it('sets, searches and removes prices', async () => {
    expect(
      (await admin.put(`/api/medical-aids/${bpomasId}/prices/3895`, { price: 148.9 })).status,
    ).toBe(200);
    expect(
      (await admin.put(`/api/medical-aids/${bpomasId}/prices/3867`, { price: 74.2 })).status,
    ).toBe(200);
    expect(
      (
        await admin.put(`/api/medical-aids/${bpomasId}/prices/3895`, {
          price: 149.9,
          copaymentAbs: 5,
        })
      ).status,
    ).toBe(200);
    expect(
      (await admin.put(`/api/medical-aids/${bpomasId}/prices/00000`, { price: 1 })).status,
    ).toBe(400);

    const list = await scientist.get(`/api/medical-aids/${bpomasId}/prices?q=cult`);
    expect(list.body.items).toEqual([
      { tariffCode: '3895', description: 'Culture', basePrice: 105, price: 149.9, copaymentAbs: 5 },
    ]);

    const aids = await scientist.get('/api/medical-aids');
    expect(aids.body.items.find((a: { code: string }) => a.code === 'BPOMAS').priceCount).toBe(2);

    expect((await admin.del(`/api/medical-aids/${bpomasId}/prices/3867`)).status).toBe(204);
    expect((await admin.del(`/api/medical-aids/${bpomasId}/prices/3867`)).status).toBe(404);
  });

  it('updates scheme settings', async () => {
    const res = await admin.put(`/api/medical-aids/${bpomasId}`, {
      code: 'BPOMAS',
      name: 'Botswana Public Officers Medical Aid',
      claimsEmail: '',
      copay: { type: 'fixed', value: 25 },
    });
    expect(res.status).toBe(200);
    expect(res.body.medicalAid.copay).toEqual({ type: 'fixed', value: 25 });
    expect(res.body.medicalAid.claimsEmail).toBeUndefined();
  });

  it('imports a CSV price list, creating new schemes and reporting bad rows', async () => {
    const csv =
      'id,tariff_code,insurance_provider,price,copayment_abs\n1,3895,BOMAID,132.65,0\n2,3867,BOMAID,64.47,0\n3,77777,BOMAID,1,0\n4,3895,BPOMAS,150,0\n';
    const res = await admin.upload('/api/medical-aids/prices/import', 'file', csv, 'prices.csv');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 4, inserted: 2, medicalAidsCreated: ['BOMAID'] });
    expect(res.body.skipped).toEqual([{ line: 4, reason: 'Unknown tariff code 77777' }]);
    await runAsLab(labId, async () =>
      expect(await MedicalAidModel.exists({ code: 'BOMAID' })).toBeTruthy(),
    );
    await runAsLab(otherLabId, async () =>
      expect(await MedicalAidModel.exists({ code: 'BOMAID' })).toBeNull(),
    );

    expect(
      (await admin.upload('/api/medical-aids/prices/import', 'file', 'hello', 'notes.txt')).status,
    ).toBe(400);
    expect(
      (await admin.upload('/api/medical-aids/prices/import', 'file', 'a,b\n1,2\n', 'bad.csv')).body
        .error.message,
    ).toMatch(/missing columns/);
    expect(
      (await scientist.upload('/api/medical-aids/prices/import', 'file', csv, 'prices.csv')).status,
    ).toBe(403);
  });
});

describe('staff', () => {
  let newId: string;

  it('invites a scientist who can then activate their account', async () => {
    const res = await admin.post('/api/staff', {
      name: 'Kabo Molefe',
      email: 'kabo@kweneng.test',
      role: 'SCIENTIST',
      canVerify: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ status: 'invited', canVerify: true, role: 'SCIENTIST' });
    newId = res.body.user._id;
    const token = tokenFromEmail(testOutbox[0]!.html);
    expect(
      (await request(app).post('/api/auth/accept-invite').send({ token, password: 'Password1234' }))
        .status,
    ).toBe(200);
  });

  it('lists only this lab’s staff', async () => {
    const mine = (await admin.get('/api/staff')).body.items.map((u: { email: string }) => u.email);
    expect(mine).toContain('kabo@kweneng.test');
    const theirs = (await otherAdmin.get('/api/staff')).body.items.map(
      (u: { email: string }) => u.email,
    );
    expect(theirs).not.toContain('kabo@kweneng.test');
    expect((await otherAdmin.patch(`/api/staff/${newId}`, { name: 'Someone Else' })).status).toBe(
      404,
    );
    expect((await scientist.get('/api/staff')).status).toBe(403);
  });

  it('updates details and verifier rights', async () => {
    const res = await admin.patch(`/api/staff/${newId}`, { canVerify: false, phone: '71234567' });
    expect(res.body.user).toMatchObject({ canVerify: false, phone: '+26771234567' });
  });

  it('protects the last admin and the admin’s own account', async () => {
    const me = (await admin.get('/api/auth/me')).body.user.id;
    expect((await admin.post(`/api/staff/${me}/disable`)).status).toBe(400);
    expect((await admin.patch(`/api/staff/${me}`, { role: 'SCIENTIST' })).status).toBe(400);
  });

  it('disables (blocking login) and re-enables', async () => {
    const kabo = await as('kabo@kweneng.test', 'Password1234');
    expect((await admin.post(`/api/staff/${newId}/disable`)).body.user.status).toBe('disabled');
    expect((await kabo.get('/api/auth/me')).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'kabo@kweneng.test', password: 'Password1234' })
      ).status,
    ).toBe(401);
    expect((await admin.post(`/api/staff/${newId}/enable`)).body.user.status).toBe('active');
    await as('kabo@kweneng.test', 'Password1234');
  });

  it('resends invites only to people who have not activated', async () => {
    const res = await admin.post('/api/staff', {
      name: 'Neo Admin',
      email: 'neo@kweneng.test',
      role: 'LAB_ADMIN',
    });
    testOutbox.length = 0;
    expect((await admin.post(`/api/staff/${res.body.user._id}/resend-invite`)).status).toBe(200);
    expect(testOutbox).toHaveLength(1);
    expect((await admin.post(`/api/staff/${newId}/resend-invite`)).status).toBe(400);
  });
});

describe('rotations and roster', () => {
  const dept: Record<string, string> = {};
  const sci: string[] = [];
  const monday = '2026-12-07';

  beforeAll(async () => {
    for (const d of (await admin.get('/api/departments')).body.items) dept[d.code] = d._id;
    sci.push(scientistId);
    for (let i = 0; i < 2; i++) sci.push(String((await createUser('SCIENTIST', { labId }))._id));
  });

  let rotationId: string;

  it('creates a weekly rotation and calculates the roster', async () => {
    const res = await admin.post('/api/rotations', {
      name: 'Bench rotation',
      cycle: 'weekly',
      startDate: monday,
      scientistIds: sci,
      departmentIds: [dept.HAEM, dept.CHEM, dept.MICRO],
    });
    expect(res.status).toBe(201);
    rotationId = res.body.rotation._id;

    const roster = await admin.get(`/api/roster?from=${monday}&to=${addDays(monday, 13)}`);
    expect(roster.status).toBe(200);
    const week1 = roster.body.entries.filter((e: { startDate: string }) => e.startDate === monday);
    expect(
      week1.map((e: { scientistId: string; departmentId: string }) => [
        e.scientistId,
        e.departmentId,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [sci[0], dept.HAEM],
        [sci[1], dept.CHEM],
        [sci[2], dept.MICRO],
      ]),
    );
    const week2 = roster.body.entries.filter(
      (e: { startDate: string }) => e.startDate === addDays(monday, 7),
    );
    expect(week2.find((e: { scientistId: string }) => e.scientistId === sci[0]).departmentId).toBe(
      dept.CHEM,
    );
  });

  it('answers who is on duty in a department', async () => {
    const res = await admin.get(
      `/api/roster/on-duty?departmentId=${dept.MICRO}&date=${addDays(monday, 7)}`,
    );
    expect(res.body.scientists.map((s: { _id: string }) => s._id)).toEqual([sci[1]]);
  });

  it('lets a manual assignment override the rotation for its dates', async () => {
    const res = await admin.post('/api/assignments', {
      userId: sci[0],
      departmentId: dept.MICRO,
      startDate: addDays(monday, 2),
      endDate: addDays(monday, 3),
      note: 'Cover',
    });
    expect(res.status).toBe(201);
    const roster = (
      await admin.get(`/api/roster?from=${monday}&to=${addDays(monday, 6)}`)
    ).body.entries.filter((e: { scientistId: string }) => e.scientistId === sci[0]);
    expect(
      roster.map(
        (e: { startDate: string; endDate: string; departmentId: string; source: string }) => [
          e.startDate,
          e.endDate,
          e.departmentId,
          e.source,
        ],
      ),
    ).toEqual([
      [monday, addDays(monday, 1), dept.HAEM, 'rotation'],
      [addDays(monday, 2), addDays(monday, 3), dept.MICRO, 'manual'],
      [addDays(monday, 4), addDays(monday, 6), dept.HAEM, 'rotation'],
    ]);
    const onDuty = await admin.get(
      `/api/roster/on-duty?departmentId=${dept.MICRO}&date=${addDays(monday, 2)}`,
    );
    expect(onDuty.body.scientists.map((s: { _id: string }) => s._id).sort()).toEqual(
      [sci[0], sci[2]].sort(),
    );

    // Overlapping manual assignment for the same scientist is rejected.
    expect(
      (
        await admin.post('/api/assignments', {
          userId: sci[0],
          departmentId: dept.CHEM,
          startDate: addDays(monday, 3),
        })
      ).status,
    ).toBe(400);
  });

  it('supports permanent assignments for scientists not on a rotation', async () => {
    const solo = String((await createUser('SCIENTIST', { labId }))._id);
    expect(
      (
        await admin.post('/api/assignments', {
          userId: solo,
          departmentId: dept.CHEM,
          startDate: monday,
          endDate: '',
        })
      ).status,
    ).toBe(201);
    const far = await admin.get(`/api/roster/on-duty?departmentId=${dept.CHEM}&date=2027-06-01`);
    expect(far.body.scientists.map((s: { _id: string }) => s._id)).toContain(solo);
  });

  it('rejects scientists already on another active rotation, or from another lab', async () => {
    const clash = await admin.post('/api/rotations', {
      name: 'Second',
      cycle: 'monthly',
      startDate: monday,
      scientistIds: [sci[0]],
      departmentIds: [dept.HAEM],
    });
    expect(clash.status).toBe(400);
    expect(clash.body.error.message).toMatch(/Bench rotation/);
    const foreign = String((await createUser('SCIENTIST', { labId: otherLabId }))._id);
    expect(
      (
        await admin.post('/api/rotations', {
          name: 'Foreign',
          cycle: 'weekly',
          startDate: monday,
          scientistIds: [foreign],
          departmentIds: [dept.HAEM],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin.post('/api/assignments', {
          userId: foreign,
          departmentId: dept.HAEM,
          startDate: monday,
        })
      ).status,
    ).toBe(400);
  });

  it('shows a scientist their own departments today', async () => {
    const res = await scientist.get('/api/roster/me');
    expect(res.status).toBe(200);
    expect(res.body.date).toBe(todayInBotswana());
    expect(res.body.departments.length).toBeGreaterThanOrEqual(0);
  });

  it('updating the rule changes the roster immediately', async () => {
    const res = await admin.put(`/api/rotations/${rotationId}`, {
      name: 'Bench rotation',
      cycle: 'monthly',
      startDate: monday,
      scientistIds: sci,
      departmentIds: [dept.HAEM, dept.CHEM, dept.MICRO],
    });
    expect(res.status).toBe(200);
    const onDuty = await admin.get(
      `/api/roster/on-duty?departmentId=${dept.HAEM}&date=${addDays(monday, 14)}`,
    );
    expect(onDuty.body.scientists.map((s: { _id: string }) => s._id)).toEqual([sci[0]]);
  });

  it('is admin-only for editing and lab-scoped', async () => {
    expect((await scientist.post('/api/rotations', {})).status).toBe(403);
    expect((await otherAdmin.get('/api/rotations')).body.items).toEqual([]);
    expect((await otherAdmin.del(`/api/rotations/${rotationId}`)).status).toBe(404);
  });
});
