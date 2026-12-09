import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { ROLES, USER_STATUSES } from '@lab/shared';

/**
 * Users are global (not tenant-plugged) because login looks them up by email across the
 * platform and doctors/super-admins have no lab. Lab-scoped queries on users must filter by
 * labId explicitly (see users.service).
 */
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ROLES, required: true },
    labId: { type: Schema.Types.ObjectId, ref: 'Lab', index: true, default: null },
    canVerify: { type: Boolean, default: false },
    status: { type: String, enum: USER_STATUSES, default: 'invited' },
    lastLoginAt: { type: Date },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date },
  },
  { timestamps: true },
);

userSchema.pre('validate', function () {
  const needsLab = this.role === 'LAB_ADMIN' || this.role === 'SCIENTIST';
  if (needsLab && !this.labId) this.invalidate('labId', 'Lab staff must belong to a lab');
  if (!needsLab && this.labId) this.invalidate('labId', `${this.role} cannot belong to a lab`);
  if (this.role !== 'SCIENTIST') this.canVerify = false;
});

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
