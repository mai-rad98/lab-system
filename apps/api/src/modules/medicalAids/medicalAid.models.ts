import { Schema, model, type InferSchemaType } from 'mongoose';
import { COPAY_TYPES } from '@lab/shared';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/** A medical aid scheme as configured by one lab. */
const medicalAidSchema = new Schema(
  {
    labId: tenantField,
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    claimsEmail: { type: String, lowercase: true, trim: true },
    /** Patient co-payment rule. e.g. BPOMAS: { type: 'percent', value: 10 }. */
    copay: {
      type: { type: String, enum: COPAY_TYPES, default: 'none' },
      value: { type: Number, default: 0, min: 0 },
    },
    requiresMemberNo: { type: Boolean, default: true },
    requiresIcd10: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
medicalAidSchema.plugin(tenantPlugin);
medicalAidSchema.index({ labId: 1, code: 1 }, { unique: true });

/** Price a lab charges a medical aid for one tariff code. */
const medicalAidPriceSchema = new Schema(
  {
    labId: tenantField,
    medicalAidId: { type: Schema.Types.ObjectId, ref: 'MedicalAid', required: true },
    tariffCode: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    copaymentAbs: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);
medicalAidPriceSchema.plugin(tenantPlugin);
medicalAidPriceSchema.index({ labId: 1, medicalAidId: 1, tariffCode: 1 }, { unique: true });

export type MedicalAid = InferSchemaType<typeof medicalAidSchema>;
export type MedicalAidPrice = InferSchemaType<typeof medicalAidPriceSchema>;
export const MedicalAidModel = model('MedicalAid', medicalAidSchema);
export const MedicalAidPriceModel = model('MedicalAidPrice', medicalAidPriceSchema);
