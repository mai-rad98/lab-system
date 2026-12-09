import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { runAsLab } from '../../lib/context';
import { seedDemoLab, seedReference, REFERENCE_FILES } from '../../scripts/seedData';
import { importMedicalAidPrices } from '../medicalAids/medicalAid.import';
import { MedicalAidModel, MedicalAidPriceModel } from '../medicalAids/medicalAid.models';
import { createLab, createUser, DOCS_DIR, PASSWORD } from '../../test/helpers';
import { Icd10CodeModel, TariffCodeModel } from './reference.models';

const silent = () => {};

describe('reference data import (real CSVs in docs/)', () => {
  let demoLabId: string;

  beforeAll(async () => {
    await seedReference(DOCS_DIR, silent);
    demoLabId = String((await seedDemoLab(DOCS_DIR, silent)).lab._id);
  });

  it('imports every ICD-10 code, including descriptions with commas', async () => {
    expect(await Icd10CodeModel.countDocuments()).toBe(5567);
    const a000 = await Icd10CodeModel.findOne({ code: 'A00.0' }).lean();
    expect(a000?.description).toBe('Cholera due to Vibrio cholerae 01, biovar cholerae');
    expect(a000?.isBillable).toBe(true);
    expect(await Icd10CodeModel.exists({ code: 'I10' })).toBeTruthy();
  });

  it('imports every tariff code, keeping non-numeric codes as strings', async () => {
    // The CSV has 714 rows; the one with id 605 (line 607) is blank and is skipped.
    expect(await TariffCodeModel.countDocuments()).toBe(713);
    const res = await seedReference(DOCS_DIR, silent);
    expect(res.tariffs.skipped).toEqual([
      { line: 607, reason: expect.stringMatching(/Missing code/) },
    ]);
    expect(await TariffCodeModel.exists({ code: 'S4614' })).toBeTruthy();
    expect((await TariffCodeModel.findOne({ code: '3895' }).lean())?.basePrice).toBe(105);
  });

  it('imports all 2,539 medical aid prices into the demo lab across 4 schemes', async () => {
    await runAsLab(demoLabId, async () => {
      expect(await MedicalAidPriceModel.countDocuments()).toBe(2539);
      const aids = await MedicalAidModel.find().sort({ code: 1 }).lean();
      expect(aids.map((a) => a.code)).toEqual(['BOMAID', 'BOTSOGO', 'BPOMAS', 'PULA']);
      expect(aids.find((a) => a.code === 'BPOMAS')?.copay).toMatchObject({
        type: 'percent',
        value: 10,
      });
    });
  });

  it('matches the sample invoice unit prices (BPOMAS)', async () => {
    const expected = { '3887': 120.3, '3924': 185.3, '3895': 148.9, '3909': 66.8, '3867': 74.2 };
    await runAsLab(demoLabId, async () => {
      const bpomas = await MedicalAidModel.findOne({ code: 'BPOMAS' }).lean();
      const rows = await MedicalAidPriceModel.find({
        medicalAidId: bpomas!._id,
        tariffCode: { $in: Object.keys(expected) },
      }).lean();
      expect(Object.fromEntries(rows.map((r) => [r.tariffCode, r.price]))).toEqual(expected);
    });
  });

  it('is idempotent when re-run', async () => {
    const again = await seedReference(DOCS_DIR, silent);
    expect(again.icd.inserted).toBe(0);
    expect(again.tariffs.inserted).toBe(0);
    const prices = await importMedicalAidPrices(
      demoLabId,
      await fs.readFile(path.join(DOCS_DIR, REFERENCE_FILES.prices)),
    );
    expect(prices.inserted).toBe(0);
    expect(prices.skipped).toHaveLength(0);
    await runAsLab(demoLabId, async () =>
      expect(await MedicalAidPriceModel.countDocuments()).toBe(2539),
    );
  });

  it('keeps price lists separate per lab and reports bad rows', async () => {
    const other = String((await createLab())._id);
    const csv =
      'id,tariff_code,insurance_provider,price,copayment_abs\n1,3895,NEWAID,150.00,5.00\n2,99999,NEWAID,10,0\n3,3867,NEWAID,abc,0\n';
    const res = await importMedicalAidPrices(other, csv);
    expect(res).toMatchObject({ total: 3, inserted: 1, medicalAidsCreated: ['NEWAID'] });
    expect(res.skipped.map((s) => s.line)).toEqual([3, 4]);
    await runAsLab(other, async () => expect(await MedicalAidPriceModel.countDocuments()).toBe(1));
    await runAsLab(demoLabId, async () =>
      expect(await MedicalAidModel.exists({ code: 'NEWAID' })).toBeNull(),
    );
  });

  it('searches ICD-10 and tariffs over the API', async () => {
    const app = createApp();
    const u = await createUser('SUPER_ADMIN');
    const token = (
      await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD })
    ).body.accessToken;
    const auth = { Authorization: `Bearer ${token}` };

    const byCode = await request(app).get('/api/reference/icd10?q=I10').set(auth);
    expect(byCode.body.items[0].code).toBe('I10');
    const byText = await request(app).get('/api/reference/icd10?q=cholera&limit=5').set(auth);
    expect(byText.body.items.length).toBeGreaterThan(0);
    expect(byText.body.items.length).toBeLessThanOrEqual(5);
    const regexSafe = await request(app).get('/api/reference/tariffs?q=(.*').set(auth);
    expect(regexSafe.status).toBe(200);
    expect(
      (await request(app).get('/api/reference/tariffs?q=3895').set(auth)).body.items[0].code,
    ).toBe('3895');
    expect((await request(app).get('/api/reference/icd10')).status).toBe(401);
  });
});
