import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Metadata for an uploaded file. The bytes live encrypted in storage under `storageKey`.
 * Not tenant-plugged: doctors (who have no lab context) upload files for a lab.
 * Access is checked in files.routes against labId and uploadedBy.
 */
const fileSchema = new Schema(
  {
    labId: { type: Schema.Types.ObjectId, ref: 'Lab', required: true, index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    storageKey: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    purpose: { type: String, enum: ['request_scan'], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export type StoredFile = InferSchemaType<typeof fileSchema>;
export const FileModel = model('File', fileSchema);
