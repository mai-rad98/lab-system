import { emitToUsers } from '../../lib/realtime';
import { sendMail, type Mail } from '../../lib/mailer';
import { UserModel } from '../users/user.model';
import { NotificationModel } from './notification.model';

export interface NotifyInput {
  userIds: string[];
  labId?: string | null;
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** Also email each recipient. */
  email?: Omit<Mail, 'to'>;
}

/** Creates in-app notifications, pushes them live, and optionally emails the recipients. */
export async function notify(input: NotifyInput): Promise<void> {
  const userIds = [...new Set(input.userIds)];
  if (!userIds.length) return;
  const docs = await NotificationModel.insertMany(
    userIds.map((userId) => ({
      userId,
      labId: input.labId ?? null,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
    })),
  );
  for (const doc of docs) emitToUsers([String(doc.userId)], 'notification', doc.toObject());

  if (input.email) {
    const users = await UserModel.find({ _id: { $in: userIds }, status: 'active' })
      .select('email')
      .lean();
    await Promise.all(users.map((u) => sendMail({ to: u.email, ...input.email! })));
  }
}

/** Active lab admins of a lab. */
export async function labAdminIds(labId: string): Promise<string[]> {
  const admins = await UserModel.find({ labId, role: 'LAB_ADMIN', status: 'active' })
    .select('_id')
    .lean();
  return admins.map((a) => String(a._id));
}
