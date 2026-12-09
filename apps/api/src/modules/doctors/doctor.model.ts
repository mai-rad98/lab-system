import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

/**
 * A doctor is platform-wide (one record, one login) and linked to every lab that registered them.
 * Not tenant-plugged; lab-side queries filter on `labs.labId` explicitly.
 */
const doctorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    phone: { type: String, required: true, index: true },
    clinic: { type: String, required: true, trim: true },
    practiceName: { type: String, required: true, trim: true },
    hpcbNumber: String,
    practiceNumbers: [
      { _id: false, medicalAidCode: { type: String, uppercase: true }, number: String },
    ],
    labs: [
      {
        _id: false,
        labId: { type: Schema.Types.ObjectId, ref: 'Lab', required: true },
        status: { type: String, enum: ['active', 'inactive'], default: 'active' },
        registeredBy: { type: Schema.Types.ObjectId, ref: 'User' },
        registeredAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);
doctorSchema.index({ 'labs.labId': 1 });

export type Doctor = InferSchemaType<typeof doctorSchema>;
export type DoctorDoc = HydratedDocument<Doctor>;
export const DoctorModel = model('Doctor', doctorSchema);
