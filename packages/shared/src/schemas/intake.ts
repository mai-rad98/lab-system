import { z } from 'zod';
import { todayInBotswana } from '../dates';
import { objectId } from './common';
import { billingSchema, patientSchema, URGENCIES } from './doctors';
import { isoDate, SAMPLE_TYPES } from './labSetup';

const optionalText = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

// ─── Capture ────────────────────────────────────────────────────────────────
/**
 * The lab admin confirms (electronic) or types in (scanned) a request. `patientId` links an
 * existing patient record; without it a new patient is created.
 */
export const captureSchema = z.object({
  patientId: objectId.optional(),
  patient: patientSchema,
  billing: billingSchema,
  testIds: z.array(objectId).min(1, 'Choose at least one test').max(50),
  icd10Codes: z.array(z.string().trim().toUpperCase().min(3)).max(12).default([]),
  clinicalNotes: optionalText(2000),
  urgency: z.enum(URGENCIES).default('routine'),
  requestDate: isoDate.refine(
    (d) => d <= todayInBotswana(),
    'Request date cannot be in the future',
  ),
});
export type CaptureInput = z.infer<typeof captureSchema>;

/** Editing a patient record directly (Patients page). */
export const updatePatientSchema = patientSchema;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;

// ─── Collection ─────────────────────────────────────────────────────────────
export const VOLUME_UNITS = ['mL', 'µL', 'g', 'swab', 'container'] as const;
export type VolumeUnit = (typeof VOLUME_UNITS)[number];

export const sampleInputSchema = z.object({
  sampleType: z.enum(SAMPLE_TYPES),
  /** What is written on the tube/label, e.g. "EDTA blood" or "Wound swab, left leg". */
  name: z.string().trim().min(2, 'Name the sample').max(80),
  container: optionalText(60),
  volume: z.coerce.number().positive('Enter the volume').max(1000),
  volumeUnit: z.enum(VOLUME_UNITS),
  testIds: z.array(objectId).min(1, 'Each sample must be for at least one test'),
});
export type SampleInput = z.infer<typeof sampleInputSchema>;

export const collectionSchema = z.object({
  samples: z.array(sampleInputSchema).min(1, 'Add at least one sample').max(20),
  note: optionalText(500),
});
export type CollectionInput = z.infer<typeof collectionSchema>;

// ─── Reception ──────────────────────────────────────────────────────────────
export const QUALITY_CHECKS = [
  'haemolysed',
  'clotted',
  'lipaemic',
  'insufficient_volume',
  'leaked',
  'wrong_container',
  'expired_container',
  'delayed_transport',
] as const;
export type QualityCheck = (typeof QUALITY_CHECKS)[number];

export const QUALITY_CHECK_LABELS: Record<QualityCheck, string> = {
  haemolysed: 'Haemolysed',
  clotted: 'Clotted',
  lipaemic: 'Lipaemic',
  insufficient_volume: 'Insufficient volume',
  leaked: 'Leaked / broken container',
  wrong_container: 'Wrong container or preservative',
  expired_container: 'Expired container',
  delayed_transport: 'Delayed transport (too old)',
};

export const SAMPLE_STATUSES = ['collected', 'accepted', 'rejected'] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

export const sampleDecisionSchema = z
  .object({
    sampleId: objectId,
    /** The label matches the request (patient name, sample ID). */
    labelOk: z.boolean(),
    /** Problems found (an accepted sample may still note e.g. "lipaemic"). */
    checks: z.array(z.enum(QUALITY_CHECKS)).default([]),
    decision: z.enum(['accepted', 'rejected']),
    reason: optionalText(500),
  })
  .refine((d) => d.decision === 'accepted' || !!d.reason, {
    path: ['reason'],
    message: 'Give the reason for rejecting the sample',
  })
  .refine((d) => d.decision === 'rejected' || d.labelOk, {
    path: ['labelOk'],
    message: 'A sample whose label does not match cannot be accepted',
  });
export type SampleDecisionInput = z.infer<typeof sampleDecisionSchema>;

export const receptionSchema = z.object({
  samples: z
    .array(sampleDecisionSchema)
    .min(1)
    .refine((l) => new Set(l.map((s) => s.sampleId)).size === l.length, 'Duplicate samples'),
});
export type ReceptionInput = z.infer<typeof receptionSchema>;

// ─── Cancel ─────────────────────────────────────────────────────────────────
export const cancelRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Give the reason for cancelling').max(500),
});
export type CancelRequestInput = z.infer<typeof cancelRequestSchema>;
