import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { REQUEST_STATUSES, URGENCIES } from '@lab/shared';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/**
 * A test request (order) sent by a doctor to a lab. Patient, medical aid and test details are
 * stored as submitted and corrected during capture, when the request is linked to a Patient.
 */
const requestSchema = new Schema(
  {
    labId: tenantField,
    requestNo: { type: String, required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    source: { type: String, enum: ['electronic', 'scanned'], required: true },
    status: { type: String, enum: REQUEST_STATUSES, required: true, index: true },
    urgency: { type: String, enum: URGENCIES, default: 'routine' },
    requestDate: { type: String, required: true }, // YYYY-MM-DD
    patient: {
      firstName: String,
      lastName: String,
      dateOfBirth: String,
      sex: { type: String, enum: ['M', 'F'] },
      omang: String,
      passportNo: String,
      phone: String,
      email: String,
      address: String,
    },
    /** The lab's patient record, linked during capture. */
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', index: true },
    capturedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    capturedAt: Date,
    cancelReason: String,
    /** Free-text name entered with a scan, before the form is captured. */
    patientNameHint: String,
    billing: {
      type: { type: String, enum: ['medical_aid', 'cash'] },
      medicalAidId: { type: Schema.Types.ObjectId, ref: 'MedicalAid' },
      medicalAidCode: String,
      medicalAidName: String,
      memberNo: String,
      mainMemberName: String,
      dependantCode: String,
    },
    tests: [
      {
        _id: false,
        testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
        code: String,
        name: String,
        departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
      },
    ],
    icd10Codes: [{ _id: false, code: String, description: String }],
    clinicalNotes: String,
    note: String,
    scannedFileId: { type: Schema.Types.ObjectId, ref: 'File' },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    statusHistory: [
      {
        _id: false,
        status: { type: String, enum: REQUEST_STATUSES },
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        note: String,
      },
    ],
  },
  { timestamps: true },
);
requestSchema.plugin(tenantPlugin);
requestSchema.index({ labId: 1, requestNo: 1 }, { unique: true });
requestSchema.index({ labId: 1, createdAt: -1 });
requestSchema.index({ labId: 1, patientId: 1, requestDate: -1 });

export type TestRequest = InferSchemaType<typeof requestSchema>;
export type TestRequestDoc = HydratedDocument<TestRequest>;
export const TestRequestModel = model('TestRequest', requestSchema);
