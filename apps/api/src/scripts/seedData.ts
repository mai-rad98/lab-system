import fs from 'node:fs/promises';
import path from 'node:path';
import { runAsLab } from '../lib/context';
import { hashPassword } from '../modules/auth/auth.service';
import { LabModel } from '../modules/labs/lab.model';
import { importMedicalAidPrices } from '../modules/medicalAids/medicalAid.import';
import { MedicalAidModel } from '../modules/medicalAids/medicalAid.models';
import { importIcd10, importTariffs } from '../modules/reference/reference.import';
import { UserModel } from '../modules/users/user.model';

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
  return { lab, prices };
}
