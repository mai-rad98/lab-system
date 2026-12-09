import { Schema, model, type InferSchemaType } from 'mongoose';
import { RESULT_FIELD_TYPES, SAMPLE_TYPES } from '@lab/shared';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

const refRangeSchema = new Schema(
  {
    sex: { type: String, enum: ['any', 'M', 'F'], default: 'any' },
    ageMinYears: Number,
    ageMaxYears: Number,
    low: Number,
    high: Number,
    normalText: String,
  },
  { _id: false },
);

const resultFieldSchema = new Schema(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, enum: RESULT_FIELD_TYPES, required: true },
    unit: String,
    decimals: Number,
    options: { type: [String], default: [] },
    refRanges: { type: [refRangeSchema], default: [] },
    criticalLow: Number,
    criticalHigh: Number,
  },
  { _id: false },
);

/**
 * A test in one lab's catalogue. The name is what appears on reports and invoices
 * (e.g. "Pus Swab Culture"); billing uses the linked tariff codes.
 */
const testSchema = new Schema(
  {
    labId: tenantField,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: String,
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    tariffCodes: { type: [String], required: true },
    sampleType: { type: String, enum: SAMPLE_TYPES, required: true },
    container: String,
    minVolumeMl: Number,
    turnaroundHours: { type: Number, required: true },
    cashPrice: { type: Number, required: true, min: 0 },
    resultFields: { type: [resultFieldSchema], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
testSchema.plugin(tenantPlugin);
testSchema.index({ labId: 1, code: 1 }, { unique: true });

export type LabTest = InferSchemaType<typeof testSchema>;
export const TestModel = model('Test', testSchema);
