import { z } from 'zod';
import { COPAY_TYPES } from '../enums';
import { isValidIsoDate } from '../dates';
import { ROTATION_CYCLES } from '../rotation';
import { bwPhone, email, objectId } from './common';

const optionalText = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const isoDate = z.string().refine(isValidIsoDate, 'Enter a valid date (YYYY-MM-DD)');

// ─── Lab profile ────────────────────────────────────────────────────────────
export const INVOICE_TRIGGERS = ['reception', 'verification', 'report'] as const;
export type InvoiceTrigger = (typeof INVOICE_TRIGGERS)[number];
export const INVOICE_TRIGGER_LABELS: Record<InvoiceTrigger, string> = {
  reception: 'When the sample is accepted at reception',
  verification: 'When all results are verified',
  report: 'When the report is released',
};

export const labProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  phone: bwPhone,
  address: z.object({ line1: optionalText(), line2: optionalText(), city: optionalText(60) }),
  banking: z.object({
    bankName: optionalText(),
    accountName: optionalText(),
    accountNumber: optionalText(40),
    branch: optionalText(),
    branchCode: optionalText(20),
    swiftCode: optionalText(20),
  }),
  practiceNumbers: z
    .array(
      z.object({
        medicalAidCode: z.string().trim().toUpperCase().min(1, 'Choose a medical aid'),
        number: z.string().trim().min(1, 'Enter the practice number').max(40),
      }),
    )
    .refine(
      (list) => new Set(list.map((p) => p.medicalAidCode)).size === list.length,
      'Each medical aid can only appear once',
    ),
  settings: z.object({
    vatRate: z.coerce.number().min(0).max(100),
    invoiceDueDays: z.coerce.number().int().min(0).max(180),
    invoiceTrigger: z.enum(INVOICE_TRIGGERS),
    requireSecondVerifier: z.boolean(),
    repeatTestWarningDays: z.coerce.number().int().min(0).max(365),
  }),
});
export type LabProfileInput = z.infer<typeof labProfileSchema>;

// ─── Departments ────────────────────────────────────────────────────────────
export const departmentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, 'Code must be 2–8 letters or digits'),
  description: optionalText(300),
  active: z.boolean().default(true),
});
export type DepartmentInput = z.infer<typeof departmentSchema>;

export const reorderSchema = z.object({
  ids: z
    .array(objectId)
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate ids'),
});

// ─── Test catalogue ─────────────────────────────────────────────────────────
export const SAMPLE_TYPES = [
  'Whole blood (EDTA)',
  'Serum',
  'Plasma (citrate)',
  'Plasma (fluoride)',
  'Plasma (heparin)',
  'Urine',
  'Stool',
  'Swab',
  'Pus',
  'Sputum',
  'CSF',
  'Body fluid',
  'Tissue',
  'Other',
] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];

export const RESULT_FIELD_TYPES = ['numeric', 'text', 'select'] as const;
export type ResultFieldType = (typeof RESULT_FIELD_TYPES)[number];

const optionalNumber = z.preprocess(
  (v) =>
    v === '' || v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
      ? undefined
      : v,
  z.coerce.number().optional(),
);

export const refRangeSchema = z
  .object({
    sex: z.enum(['any', 'M', 'F']).default('any'),
    ageMinYears: optionalNumber.pipe(z.number().min(0).max(150).optional()),
    ageMaxYears: optionalNumber.pipe(z.number().min(0).max(150).optional()),
    low: optionalNumber,
    high: optionalNumber,
    /** For text/select fields, the normal value(s), e.g. "Negative". */
    normalText: optionalText(80),
  })
  .refine((r) => r.low === undefined || r.high === undefined || r.low <= r.high, {
    path: ['high'],
    message: 'High must be ≥ low',
  })
  .refine(
    (r) =>
      r.ageMinYears === undefined || r.ageMaxYears === undefined || r.ageMinYears < r.ageMaxYears,
    {
      path: ['ageMaxYears'],
      message: 'Max age must be greater than min age',
    },
  );
export type RefRange = z.infer<typeof refRangeSchema>;

export const resultFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]{0,39}$/, 'Lowercase letters, digits and _ only (e.g. haemoglobin)'),
    name: z.string().trim().min(1).max(80),
    type: z.enum(RESULT_FIELD_TYPES),
    unit: optionalText(30),
    decimals: optionalNumber.pipe(z.number().int().min(0).max(4).optional()),
    options: z.array(z.string().trim().min(1).max(60)).default([]),
    refRanges: z.array(refRangeSchema).default([]),
    criticalLow: optionalNumber,
    criticalHigh: optionalNumber,
  })
  .refine((f) => f.type !== 'select' || f.options.length >= 2, {
    path: ['options'],
    message: 'A list field needs at least 2 options',
  })
  .refine(
    (f) =>
      f.criticalLow === undefined || f.criticalHigh === undefined || f.criticalLow < f.criticalHigh,
    {
      path: ['criticalHigh'],
      message: 'Critical high must be above critical low',
    },
  );
export type ResultField = z.infer<typeof resultFieldSchema>;

export const testSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,20}$/, 'Code must be 2–20 letters, digits, - or _'),
    description: optionalText(500),
    departmentId: objectId,
    tariffCodes: z.array(z.string().trim().min(1)).min(1, 'Link at least one tariff code').max(20),
    sampleType: z.enum(SAMPLE_TYPES),
    container: optionalText(60),
    minVolumeMl: optionalNumber.pipe(z.number().min(0).max(1000).optional()),
    turnaroundHours: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 60),
    /** Price for patients paying cash. Defaults to the sum of the tariffs' base prices. */
    cashPrice: optionalNumber.pipe(z.number().min(0).optional()),
    resultFields: z.array(resultFieldSchema).min(1, 'Add at least one result field'),
    active: z.boolean().default(true),
  })
  .refine((t) => new Set(t.resultFields.map((f) => f.key)).size === t.resultFields.length, {
    path: ['resultFields'],
    message: 'Result field keys must be unique',
  })
  .refine((t) => new Set(t.tariffCodes).size === t.tariffCodes.length, {
    path: ['tariffCodes'],
    message: 'Duplicate tariff code',
  });
export type TestInput = z.infer<typeof testSchema>;

// ─── Medical aids ───────────────────────────────────────────────────────────
export const medicalAidSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,20}$/, 'Code must be 2–20 letters or digits'),
    name: z.string().trim().min(2).max(120),
    claimsEmail: z
      .union([z.literal(''), email])
      .optional()
      .transform((v) => v || undefined),
    copay: z.object({ type: z.enum(COPAY_TYPES), value: z.coerce.number().min(0) }),
    requiresMemberNo: z.boolean().default(true),
    requiresIcd10: z.boolean().default(true),
    active: z.boolean().default(true),
  })
  .refine((m) => m.copay.type !== 'percent' || m.copay.value <= 100, {
    path: ['copay', 'value'],
    message: 'Percentage cannot exceed 100',
  });
export type MedicalAidInput = z.infer<typeof medicalAidSchema>;

export const priceSchema = z.object({
  price: z.coerce.number().min(0),
  copaymentAbs: z.coerce.number().min(0).default(0),
});
export type PriceInput = z.infer<typeof priceSchema>;

// ─── Staff ──────────────────────────────────────────────────────────────────
export const STAFF_ROLES = ['LAB_ADMIN', 'SCIENTIST'] as const;

export const inviteStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  phone: z
    .union([z.literal(''), bwPhone])
    .optional()
    .transform((v) => v || undefined),
  role: z.enum(STAFF_ROLES),
  canVerify: z.boolean().default(false),
});
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;

export const updateStaffSchema = inviteStaffSchema.omit({ email: true }).partial();
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

// ─── Rotations & assignments ────────────────────────────────────────────────
const uniqueIds = (label: string) =>
  z
    .array(objectId)
    .min(1, `Choose at least one ${label}`)
    .refine((ids) => new Set(ids).size === ids.length, `Duplicate ${label}`);

export const rotationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  cycle: z.enum(ROTATION_CYCLES),
  startDate: isoDate,
  scientistIds: uniqueIds('scientist'),
  departmentIds: uniqueIds('department'),
  active: z.boolean().default(true),
});
export type RotationInput = z.infer<typeof rotationSchema>;

export const assignmentSchema = z
  .object({
    userId: objectId,
    departmentId: objectId,
    startDate: isoDate,
    /** Empty = open-ended (permanent assignment). */
    endDate: z
      .union([z.literal(''), z.null(), isoDate])
      .optional()
      .transform((v) => v || null),
    note: optionalText(200),
  })
  .refine((a) => !a.endDate || a.endDate >= a.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after the start date',
  });
export type AssignmentInput = z.infer<typeof assignmentSchema>;

export const rosterQuerySchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.to >= q.from, { path: ['to'], message: '"to" must be on or after "from"' });
