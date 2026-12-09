import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/** A patient of one lab. Matched at capture by Omang, by surname + date of birth, or by phone. */
const patientSchema = new Schema(
  {
    labId: tenantField,
    /** Lab-specific patient number, e.g. DEMO-P000042. */
    patientNo: { type: String, required: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    dateOfBirth: { type: String, required: true }, // YYYY-MM-DD
    sex: { type: String, enum: ['M', 'F'], required: true },
    omang: String,
    passportNo: String,
    phone: { type: String, required: true },
    email: String,
    address: String,
    /** Latest medical aid details (updated at each capture). */
    medicalAid: {
      medicalAidId: { type: Schema.Types.ObjectId, ref: 'MedicalAid' },
      medicalAidCode: String,
      memberNo: String,
      mainMemberName: String,
      dependantCode: String,
    },
  },
  { timestamps: true },
);
patientSchema.plugin(tenantPlugin);
patientSchema.index({ labId: 1, patientNo: 1 }, { unique: true });
patientSchema.index(
  { labId: 1, omang: 1 },
  { unique: true, partialFilterExpression: { omang: { $type: 'string' } } },
);
patientSchema.index({ labId: 1, lastName: 1, dateOfBirth: 1 });
patientSchema.index({ labId: 1, phone: 1 });

export type Patient = InferSchemaType<typeof patientSchema>;
export type PatientDoc = HydratedDocument<Patient>;
export const PatientModel = model('Patient', patientSchema);
