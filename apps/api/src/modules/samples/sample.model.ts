import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { QUALITY_CHECKS, SAMPLE_STATUSES, SAMPLE_TYPES, VOLUME_UNITS } from '@lab/shared';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/**
 * A physical sample (tube, swab, container). `sampleId` is the unique, human-readable ID printed
 * on the barcode label: <LAB>-YYMMDD-NNNN.
 */
const sampleSchema = new Schema(
  {
    labId: tenantField,
    sampleId: { type: String, required: true },
    requestId: { type: Schema.Types.ObjectId, ref: 'TestRequest', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    sampleType: { type: String, enum: SAMPLE_TYPES, required: true },
    name: { type: String, required: true },
    container: String,
    volume: { type: Number, required: true },
    volumeUnit: { type: String, enum: VOLUME_UNITS, required: true },
    tests: [
      {
        _id: false,
        testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
        code: String,
        name: String,
        departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
      },
    ],
    status: { type: String, enum: SAMPLE_STATUSES, default: 'collected', index: true },
    collectedAt: { type: Date, default: Date.now },
    collectedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Set when this sample replaces rejected one(s). */
    replaces: [{ type: Schema.Types.ObjectId, ref: 'Sample' }],
    reception: {
      receivedAt: Date,
      receivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      labelOk: Boolean,
      checks: { type: [String], enum: QUALITY_CHECKS, default: undefined },
      reason: String,
    },
  },
  { timestamps: true },
);
sampleSchema.plugin(tenantPlugin);
sampleSchema.index({ labId: 1, sampleId: 1 }, { unique: true });
sampleSchema.index({ labId: 1, status: 1, collectedAt: -1 });

export type Sample = InferSchemaType<typeof sampleSchema>;
export type SampleDoc = HydratedDocument<Sample>;
export const SampleModel = model('Sample', sampleSchema);
