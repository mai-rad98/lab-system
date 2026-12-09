import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const labSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    /** Short code, also used as the sample ID prefix (e.g. KWL → KWL-251209-0042). */
    code: { type: String, required: true, uppercase: true, trim: true, unique: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    address: {
      line1: String,
      line2: String,
      city: String,
    },
    logoFileId: { type: String },
    banking: {
      bankName: String,
      accountName: String,
      accountNumber: String,
      branch: String,
      branchCode: String,
      swiftCode: String,
    },
    /** Lab practice number per medical aid (printed on invoices). */
    practiceNumbers: [
      {
        _id: false,
        medicalAidCode: { type: String, required: true, uppercase: true },
        number: { type: String, required: true },
      },
    ],
    settings: {
      vatRate: { type: Number, default: 0 },
      invoiceDueDays: { type: Number, default: 0 },
      invoiceTrigger: {
        type: String,
        enum: ['reception', 'verification', 'report'],
        default: 'report',
      },
      requireSecondVerifier: { type: Boolean, default: true },
      repeatTestWarningDays: { type: Number, default: 30 },
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type Lab = InferSchemaType<typeof labSchema>;
export type LabDoc = HydratedDocument<Lab>;
export const LabModel = model('Lab', labSchema);
