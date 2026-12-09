import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Append-only audit trail (Botswana Data Protection Act). Not tenant-plugged so that
 * platform-level events (login, lab creation) can be recorded; labId is set when known
 * and lab admins only ever query their own lab's rows.
 */
const auditSchema = new Schema(
  {
    labId: { type: Schema.Types.ObjectId, ref: 'Lab', index: true, default: null },
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    role: String,
    action: { type: String, required: true, index: true },
    entity: { type: String, required: true },
    entityId: { type: String, index: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    meta: Schema.Types.Mixed,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ labId: 1, createdAt: -1 });

for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'replaceOne',
] as const) {
  auditSchema.pre(op as 'updateOne', function () {
    throw new Error('Audit log is append-only');
  });
}

export type AuditLog = InferSchemaType<typeof auditSchema>;
export const AuditLogModel = model('AuditLog', auditSchema);
