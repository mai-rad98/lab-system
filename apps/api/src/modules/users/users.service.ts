import type { Role } from '@lab/shared';
import { conflict } from '../../lib/errors';
import { audit } from '../audit/audit.service';
import { sendInvite } from '../auth/auth.service';
import { UserModel, type UserDoc } from './user.model';

export interface InviteUserInput {
  name: string;
  email: string;
  phone?: string;
  role: Role;
  labId?: string | null;
  canVerify?: boolean;
}

/** Creates an account in "invited" state and emails a set-password link. */
export async function inviteUser(input: InviteUserInput, inviterOrg: string): Promise<UserDoc> {
  const email = input.email.toLowerCase();
  if (await UserModel.exists({ email })) throw conflict('A user with this email already exists');
  const user = await UserModel.create({
    name: input.name,
    email,
    phone: input.phone,
    role: input.role,
    labId: input.labId ?? null,
    canVerify: input.canVerify ?? false,
    status: 'invited',
  });
  await audit({
    action: 'user.invited',
    entity: 'User',
    entityId: user._id,
    after: user,
    labId: input.labId ?? null,
  });
  await sendInvite(user, inviterOrg);
  return user;
}
