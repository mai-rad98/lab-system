import { Schema, model, type InferSchemaType } from 'mongoose';

/** Single-use tokens emailed to users: account invites and password resets. Stored hashed. */
const authTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['invite', 'reset'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });

export type AuthToken = InferSchemaType<typeof authTokenSchema>;
export const AuthTokenModel = model('AuthToken', authTokenSchema);
