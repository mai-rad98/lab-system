import { Schema, model, type InferSchemaType } from 'mongoose';

/** In-app notification for one user (lab staff or doctor). */
const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    labId: { type: Schema.Types.ObjectId, ref: 'Lab', default: null },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: String,
    /** Path in the web app to open, e.g. /lab/requests/<id>. */
    link: String,
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86_400 });

export type Notification = InferSchemaType<typeof notificationSchema>;
export const NotificationModel = model('Notification', notificationSchema);
