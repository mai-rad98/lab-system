import fs from 'node:fs/promises';
import path from 'node:path';
import { runAsLab } from '../lib/context';
import { hashPassword } from '../modules/auth/auth.service';
import { LabModel } from '../modules/labs/lab.model';
import { importMedicalAidPrices } from '../modules/medicalAids/medicalAid.import';
import { MedicalAidModel } from '../modules/medicalAids/medicalAid.models';
import { importIcd10, importTariffs } from '../modules/reference/reference.import';
import { UserModel } from '../modules/users/user.model';
import { DepartmentModel } from '../modules/departments/department.model';
import { TestModel } from '../modules/tests/test.model';
import { RotationModel } from '../modules/rotations/rotation.models';
import { addDays, todayInBotswana } from '@lab/shared';

export const REFERENCE_FILES = {
  icd10: 'icd10_codes (1).csv',
  tariffs: 'tariff_codes (1).csv',
  prices: 'insurance_pricings (1).csv',
};

/** Botswana schemes found in the price list. Co-pay rules other than BPOMAS must be set by the lab. */
const MEDICAL_AIDS = [
  {
    code: 'BOMAID',
    name: 'Botswana Medical Aid Society (BOMaid)',
    copay: { type: 'none', value: 0 },
  },
  {
    code: 'BPOMAS',
    name: 'Botswana Public Officers Medical Aid Scheme (BPOMAS)',
    copay: { type: 'percent', value: 10 },
  },
  { code: 'PULA', name: 'Pula Medical Aid Fund', copay: { type: 'none', value: 0 } },
  { code: 'BOTSOGO', name: 'Botsogo Health Plan', copay: { type: 'none', value: 0 } },
] as const;

export const DEMO_PASSWORD = 'Demo12345678';

export async function seedReference(dataDir: string, log: (msg: string) => void = console.log) {
  const icd = await importIcd10(await fs.readFile(path.join(dataDir, REFERENCE_FILES.icd10)));
  log(
    `ICD-10: ${icd.total} rows (${icd.inserted} new, ${icd.updated} updated, ${icd.skipped.length} skipped)`,
  );
  const tariffs = await importTariffs(
    await fs.readFile(path.join(dataDir, REFERENCE_FILES.tariffs)),
  );
  log(
    `Tariffs: ${tariffs.total} rows (${tariffs.inserted} new, ${tariffs.updated} updated, ${tariffs.skipped.length} skipped)`,
  );
  return { icd, tariffs };
}

export async function seedSuperAdmin(
  email: string,
  password: string,
  log: (msg: string) => void = console.log,
) {
  const existing = await UserModel.findOne({ email: email.toLowerCase() });
  if (existing) {
    log(`Super-admin ${email} already exists`);
    return existing;
  }
  const user = await UserModel.create({
    name: 'Platform Admin',
    email,
    role: 'SUPER_ADMIN',
    status: 'active',
    passwordHash: await hashPassword(password),
  });
  log(`Super-admin created: ${email}`);
  return user;
}

/** Demo lab with an admin, two scientists and the four medical aids + their price lists. */
export async function seedDemoLab(dataDir: string, log: (msg: string) => void = console.log) {
  let lab = await LabModel.findOne({ code: 'DEMO' });
  if (!lab) {
    lab = await LabModel.create({
      name: 'Demo Laboratories',
      code: 'DEMO',
      email: 'lab@demo.labsystem.local',
      phone: '+2673900000',
      address: { line1: 'Plot 1234', line2: 'Main Mall', city: 'Gaborone' },
      banking: {
        bankName: 'First National Bank',
        accountName: 'Demo Laboratories',
        accountNumber: '62000000000',
        branch: 'Mall Branch',
        branchCode: '281467',
      },
      practiceNumbers: MEDICAL_AIDS.map((a, i) => ({
        medicalAidCode: a.code,
        number: `DEMO-${a.code}-${1000 + i}`,
      })),
    });
    log('Demo lab created: Demo Laboratories (DEMO)');
  }
  const labId = String(lab._id);
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const staff = [
    {
      name: 'Demo Lab Admin',
      email: 'admin@demo.labsystem.local',
      role: 'LAB_ADMIN',
      canVerify: false,
    },
    {
      name: 'Demo Scientist',
      email: 'scientist@demo.labsystem.local',
      role: 'SCIENTIST',
      canVerify: false,
    },
    {
      name: 'Demo Pathologist',
      email: 'verifier@demo.labsystem.local',
      role: 'SCIENTIST',
      canVerify: true,
    },
    {
      name: 'Demo Scientist Two',
      email: 'scientist2@demo.labsystem.local',
      role: 'SCIENTIST',
      canVerify: false,
    },
  ] as const;
  for (const s of staff) {
    if (await UserModel.exists({ email: s.email })) continue;
    await UserModel.create({ ...s, labId, status: 'active', passwordHash });
    log(`  ${s.role}${s.canVerify ? ' (verifier)' : ''}: ${s.email}`);
  }

  await runAsLab(labId, async () => {
    for (const aid of MEDICAL_AIDS) {
      await MedicalAidModel.updateOne(
        { code: aid.code },
        {
          $setOnInsert: {
            code: aid.code,
            name: aid.name,
            copay: aid.copay,
            claimsEmail: `claims@${aid.code.toLowerCase()}.example`,
          },
        },
        { upsert: true },
      );
    }
  });

  const prices = await importMedicalAidPrices(
    labId,
    await fs.readFile(path.join(dataDir, REFERENCE_FILES.prices)),
  );
  log(
    `Medical aid prices: ${prices.total} rows (${prices.inserted} new, ${prices.updated} updated, ${prices.skipped.length} skipped)`,
  );
  await runAsLab(labId, () => seedDemoCatalogue(labId, log));
  return { lab, prices };
}

const range = (low: number, high: number, sex: 'any' | 'M' | 'F' = 'any') => ({ sex, low, high });
const normal = (normalText: string) => [{ sex: 'any', normalText }];

/**
 * Demo departments, tests (tariff codes from the real tariff list) and a monthly rotation.
 * Skipped when the lab already has departments, so it never overwrites real setup.
 */
async function seedDemoCatalogue(labId: string, log: (msg: string) => void) {
  if (await DepartmentModel.exists({})) return;
  const [haem, chem, micro, sero] = await DepartmentModel.insertMany([
    { name: 'Haematology', code: 'HAEM', priority: 0 },
    { name: 'Chemistry', code: 'CHEM', priority: 1 },
    { name: 'Microbiology', code: 'MICRO', priority: 2, description: 'Cultures take 24–72 hours' },
    { name: 'Serology', code: 'SERO', priority: 3 },
  ]);
  const swab = { sampleType: 'Pus', container: 'Amies swab', departmentId: micro!._id };
  const organism = { key: 'organism', name: 'Organism', type: 'text' };
  await TestModel.insertMany([
    {
      name: 'Full Blood Count',
      code: 'FBC',
      departmentId: haem!._id,
      tariffCodes: ['3755'],
      sampleType: 'Whole blood (EDTA)',
      container: 'Purple top',
      minVolumeMl: 2,
      turnaroundHours: 4,
      cashPrice: 113,
      resultFields: [
        {
          key: 'hb',
          name: 'Haemoglobin',
          type: 'numeric',
          unit: 'g/dL',
          decimals: 1,
          refRanges: [range(13, 17, 'M'), range(12, 15, 'F')],
          criticalLow: 7,
          criticalHigh: 20,
        },
        {
          key: 'wbc',
          name: 'White cell count',
          type: 'numeric',
          unit: '×10⁹/L',
          decimals: 1,
          refRanges: [range(4, 11)],
          criticalLow: 1,
          criticalHigh: 30,
        },
        {
          key: 'plt',
          name: 'Platelets',
          type: 'numeric',
          unit: '×10⁹/L',
          decimals: 0,
          refRanges: [range(150, 400)],
          criticalLow: 20,
          criticalHigh: 1000,
        },
      ],
    },
    {
      name: 'ESR',
      code: 'ESR',
      departmentId: haem!._id,
      tariffCodes: ['3743'],
      sampleType: 'Whole blood (EDTA)',
      container: 'Purple top',
      turnaroundHours: 4,
      cashPrice: 30,
      resultFields: [
        {
          key: 'esr',
          name: 'ESR',
          type: 'numeric',
          unit: 'mm/hr',
          decimals: 0,
          refRanges: [range(0, 15, 'M'), range(0, 20, 'F')],
        },
      ],
    },
    {
      name: 'Urea & Electrolytes',
      code: 'UE',
      departmentId: chem!._id,
      tariffCodes: ['4171'],
      sampleType: 'Serum',
      container: 'Yellow top (SST)',
      minVolumeMl: 3,
      turnaroundHours: 6,
      cashPrice: 176,
      resultFields: [
        {
          key: 'sodium',
          name: 'Sodium',
          type: 'numeric',
          unit: 'mmol/L',
          decimals: 0,
          refRanges: [range(135, 145)],
          criticalLow: 120,
          criticalHigh: 160,
        },
        {
          key: 'potassium',
          name: 'Potassium',
          type: 'numeric',
          unit: 'mmol/L',
          decimals: 1,
          refRanges: [range(3.5, 5.1)],
          criticalLow: 2.5,
          criticalHigh: 6.5,
        },
        {
          key: 'urea',
          name: 'Urea',
          type: 'numeric',
          unit: 'mmol/L',
          decimals: 1,
          refRanges: [range(2.5, 7.8)],
        },
        {
          key: 'creatinine',
          name: 'Creatinine',
          type: 'numeric',
          unit: 'µmol/L',
          decimals: 0,
          refRanges: [range(64, 104, 'M'), range(49, 90, 'F')],
        },
      ],
    },
    {
      name: 'Glucose (fasting)',
      code: 'GLU',
      departmentId: chem!._id,
      tariffCodes: ['4057'],
      sampleType: 'Plasma (fluoride)',
      container: 'Grey top',
      turnaroundHours: 2,
      cashPrice: 40,
      description: 'Patient must fast for 8 hours',
      resultFields: [
        {
          key: 'glucose',
          name: 'Glucose',
          type: 'numeric',
          unit: 'mmol/L',
          decimals: 1,
          refRanges: [range(3.9, 5.6)],
          criticalLow: 2.5,
          criticalHigh: 25,
        },
      ],
    },
    {
      name: 'C-Reactive Protein',
      code: 'CRP',
      departmentId: chem!._id,
      tariffCodes: ['3947'],
      sampleType: 'Serum',
      container: 'Yellow top (SST)',
      turnaroundHours: 4,
      cashPrice: 117,
      resultFields: [
        {
          key: 'crp',
          name: 'CRP',
          type: 'numeric',
          unit: 'mg/L',
          decimals: 1,
          refRanges: [range(0, 5)],
        },
      ],
    },
    // The five pus swab tests below match the lines on the sample BPOMAS invoice.
    {
      name: 'Pus Swab Microscopy',
      code: 'PUSMIC',
      tariffCodes: ['3867'],
      turnaroundHours: 4,
      cashPrice: 52,
      ...swab,
      resultFields: [
        { key: 'gram', name: 'Gram stain', type: 'text' },
        {
          key: 'pus_cells',
          name: 'Pus cells',
          type: 'select',
          options: ['None seen', 'Few', 'Moderate', 'Many'],
          refRanges: normal('None seen'),
        },
      ],
    },
    {
      name: 'Pus Swab Culture',
      code: 'PUSCULT',
      tariffCodes: ['3895'],
      turnaroundHours: 48,
      cashPrice: 105,
      ...swab,
      resultFields: [
        {
          key: 'growth',
          name: 'Growth',
          type: 'select',
          options: ['No growth', 'Scanty growth', 'Moderate growth', 'Heavy growth'],
          refRanges: normal('No growth'),
        },
        organism,
      ],
    },
    {
      name: 'Pus Swab Anaerobic Culture',
      code: 'PUSANA',
      tariffCodes: ['3909'],
      turnaroundHours: 72,
      cashPrice: 47,
      ...swab,
      resultFields: [
        {
          key: 'growth',
          name: 'Anaerobic growth',
          type: 'select',
          options: ['No growth', 'Growth'],
          refRanges: normal('No growth'),
        },
        organism,
      ],
    },
    {
      name: 'Isolate Identification',
      code: 'ISOID',
      tariffCodes: ['3924'],
      turnaroundHours: 24,
      cashPrice: 135,
      ...swab,
      resultFields: [organism],
    },
    {
      name: 'Antimicrobial Susceptibility (AST)',
      code: 'AST',
      tariffCodes: ['3887'],
      turnaroundHours: 24,
      cashPrice: 87,
      ...swab,
      resultFields: [
        organism,
        { key: 'susceptibility', name: 'Susceptibility report', type: 'text' },
      ],
    },
    {
      name: 'HIV ELISA',
      code: 'HIV',
      departmentId: sero!._id,
      tariffCodes: ['3932'],
      sampleType: 'Serum',
      container: 'Yellow top (SST)',
      turnaroundHours: 24,
      cashPrice: 152,
      resultFields: [
        {
          key: 'result',
          name: 'HIV 1/2 antibodies',
          type: 'select',
          options: ['Non-reactive', 'Reactive', 'Indeterminate'],
          refRanges: normal('Non-reactive'),
        },
      ],
    },
  ]);

  // Monthly rotation of the demo scientists through Haematology → Chemistry → Microbiology, from this week's Monday.
  const scientists = (
    await UserModel.find({ labId, role: 'SCIENTIST' }).sort({ email: 1 }).select('_id').lean()
  ).map((u) => u._id);
  const today = todayInBotswana();
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  await RotationModel.create({
    name: 'Bench rotation',
    cycle: 'monthly',
    startDate: addDays(today, -dow),
    scientistIds: scientists,
    departmentIds: [haem!._id, chem!._id, micro!._id],
  });
  log('  Demo catalogue: 4 departments, 11 tests, 1 monthly rotation');
}
