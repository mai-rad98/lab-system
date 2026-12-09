import { z } from 'zod';
import { isValidOmang } from '../validators';
import { todayInBotswana } from '../dates';
import { bwPhone, email, objectId } from './common';
import { isoDate } from './labSetup';

const optionalText = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

// ─── Doctors ────────────────────────────────────────────────────────────────
const practiceNumbers = z
  .array(
    z.object({
      medicalAidCode: z.string().trim().toUpperCase().min(1, 'Choose a medical aid'),
      number: z.string().trim().min(1, 'Enter the practice number').max(40),
    }),
  )
  .default([])
  .refine(
    (l) => new Set(l.map((p) => p.medicalAidCode)).size === l.length,
    'Each medical aid can only appear once',
  );

const doctorDetails = z.object({
  name: z.string().trim().min(2, 'Enter the doctor’s name').max(120),
  phone: bwPhone,
  clinic: z.string().trim().min(2, 'Enter the clinic').max(120),
  practiceName: z.string().trim().min(2, 'Enter the practice name').max(120),
  /** Botswana Health Professions Council registration number. */
  hpcbNumber: optionalText(40),
  practiceNumbers,
});

/** Lab admin registers a doctor (or links an existing one with the same email). */
export const registerDoctorSchema = doctorDetails.extend({ email });
export type RegisterDoctorInput = z.infer<typeof registerDoctorSchema>;

/** Doctor edits their own profile; lab admins may edit a doctor who hasn't activated yet. */
export const updateDoctorSchema = doctorDetails;
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;

// ─── Test requests ──────────────────────────────────────────────────────────
export const URGENCIES = ['routine', 'urgent'] as const;
export type Urgency = (typeof URGENCIES)[number];
export const BILLING_TYPES = ['medical_aid', 'cash'] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const patientSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Enter the first name').max(60),
    lastName: z.string().trim().min(1, 'Enter the surname').max(60),
    dateOfBirth: isoDate.refine(
      (d) => d <= todayInBotswana(),
      'Date of birth cannot be in the future',
    ),
    sex: z.enum(['M', 'F'], { message: 'Choose the sex' }),
    omang: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => !v || isValidOmang(v), 'Omang must be 9 digits with 1 or 2 as the 5th digit'),
    passportNo: optionalText(30),
    phone: bwPhone,
    email: z
      .union([z.literal(''), email])
      .optional()
      .transform((v) => v || undefined),
    address: optionalText(200),
  })
  .refine((p) => !p.omang || p.omang[4] === (p.sex === 'M' ? '1' : '2'), {
    path: ['omang'],
    message: 'Omang does not match the sex selected (5th digit: 1 = male, 2 = female)',
  });
export type PatientInput = z.infer<typeof patientSchema>;

export const billingSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('cash') }),
  z.object({
    type: z.literal('medical_aid'),
    medicalAidId: objectId,
    memberNo: optionalText(40),
    mainMemberName: optionalText(120),
    dependantCode: optionalText(10),
  }),
]);
export type BillingInput = z.infer<typeof billingSchema>;

/** A request filled in electronically by the doctor. */
export const electronicRequestSchema = z.object({
  labId: objectId,
  patient: patientSchema,
  billing: billingSchema,
  testIds: z.array(objectId).min(1, 'Choose at least one test').max(50),
  icd10Codes: z.array(z.string().trim().toUpperCase().min(3)).max(12).default([]),
  /** Why the tests are needed: required for medical aid claims. */
  clinicalNotes: optionalText(2000),
  urgency: z.enum(URGENCIES).default('routine'),
});
export type ElectronicRequestInput = z.infer<typeof electronicRequestSchema>;

/** Fields sent with an uploaded scan of a paper request form. */
export const scannedRequestSchema = z.object({
  labId: objectId,
  patientName: optionalText(120),
  urgency: z.enum(URGENCIES).default('routine'),
  note: optionalText(1000),
});
export type ScannedRequestInput = z.infer<typeof scannedRequestSchema>;

export const REQUEST_STATUS_LABELS = {
  SUBMITTED: 'Submitted',
  PENDING_CAPTURE: 'Waiting for capture',
  CAPTURED: 'Captured',
  COLLECTED: 'Sample collected',
  RECEIVED: 'Received in lab',
  REJECTED: 'Sample rejected',
  IN_PROGRESS: 'In progress',
  RESULTED: 'Results entered',
  VERIFIED: 'Verified',
  REPORTED: 'Report ready',
  CANCELLED: 'Cancelled',
} as const;
