import bcrypt from 'bcryptjs';
import type { Types } from 'mongoose';
import type { AuthUser } from '@lab/shared';
import { env } from '../../config/env';
import { sendMail } from '../../lib/mailer';
import { inviteEmail, resetEmail } from '../../lib/emails';
import { AppError, badRequest, unauthorized } from '../../lib/errors';
import { randomToken, safeEqual, sha256, signAccessToken } from '../../lib/tokens';
import { audit } from '../audit/audit.service';
import { LabModel } from '../labs/lab.model';
import { UserModel, type UserDoc } from '../users/user.model';
import { AuthTokenModel } from './authToken.model';
import { SessionModel } from './session.model';

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const INVITE_TTL_HOURS = 72;
const RESET_TTL_HOURS = 1;

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Platform administrator',
  LAB_ADMIN: 'Lab administrator',
  SCIENTIST: 'Laboratory scientist',
  DOCTOR: 'Doctor',
};

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS);

/** Used to keep response time similar whether or not the email exists. */
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS));

export async function toAuthUser(
  user: Pick<UserDoc, '_id' | 'name' | 'email' | 'role' | 'labId' | 'canVerify'>,
): Promise<AuthUser> {
  const lab = user.labId ? await LabModel.findById(user.labId).select('name').lean() : null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    labId: user.labId ? String(user.labId) : null,
    labName: lab?.name ?? null,
    canVerify: user.canVerify,
  };
}

async function issueTokens(user: UserDoc, meta: ClientMeta): Promise<LoginResult> {
  const secret = randomToken();
  const session = await SessionModel.create({
    userId: user._id,
    tokenHash: sha256(secret),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return {
    accessToken: signAccessToken({
      sub: String(user._id),
      role: user.role,
      labId: user.labId ? String(user.labId) : null,
    }),
    refreshToken: `${session._id}.${secret}`,
    user: await toAuthUser(user),
  };
}

export async function login(
  email: string,
  password: string,
  meta: ClientMeta,
): Promise<LoginResult> {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const fail = () => unauthorized('Incorrect email or password');

  if (!user || !user.passwordHash) {
    await bcrypt.compare(password, await getDummyHash());
    throw fail();
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(423, 'Too many failed attempts. Try again in a few minutes.', 'LOCKED');
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    user.failedLoginCount = (user.failedLoginCount ?? 0) + 1;
    if (user.failedLoginCount >= MAX_FAILED_LOGINS) {
      user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60_000);
      user.failedLoginCount = 0;
    }
    await user.save();
    await audit({
      action: 'auth.login_failed',
      entity: 'User',
      entityId: user._id,
      userId: String(user._id),
      labId: user.labId ? String(user.labId) : null,
    });
    throw fail();
  }
  if (user.status !== 'active') throw unauthorized('Account is not active');

  user.failedLoginCount = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  await audit({
    action: 'auth.login',
    entity: 'User',
    entityId: user._id,
    userId: String(user._id),
    labId: user.labId ? String(user.labId) : null,
    meta: { ip: meta.ip },
  });
  return issueTokens(user, meta);
}

function parseRefreshToken(raw: string | undefined) {
  const [id, secret] = (raw ?? '').split('.');
  if (!id || !secret || !/^[a-f\d]{24}$/i.test(id))
    throw unauthorized('Session expired, please log in again');
  return { id, secret };
}

/** Rotates the refresh token. Presenting an already-rotated token revokes the session (theft detection). */
export async function refresh(raw: string | undefined, meta: ClientMeta): Promise<LoginResult> {
  const { id, secret } = parseRefreshToken(raw);
  const session = await SessionModel.findById(id);
  const expired = () => unauthorized('Session expired, please log in again');
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw expired();

  if (!safeEqual(session.tokenHash, sha256(secret))) {
    session.revokedAt = new Date();
    await session.save();
    await audit({
      action: 'auth.refresh_reuse_detected',
      entity: 'Session',
      entityId: session._id,
      userId: String(session.userId),
    });
    throw expired();
  }

  const user = await UserModel.findById(session.userId);
  if (!user || user.status !== 'active') throw expired();

  const newSecret = randomToken();
  session.tokenHash = sha256(newSecret);
  session.lastUsedAt = new Date();
  session.ip = meta.ip;
  await session.save();

  return {
    accessToken: signAccessToken({
      sub: String(user._id),
      role: user.role,
      labId: user.labId ? String(user.labId) : null,
    }),
    refreshToken: `${session._id}.${newSecret}`,
    user: await toAuthUser(user),
  };
}

export async function logout(raw: string | undefined): Promise<void> {
  try {
    const { id } = parseRefreshToken(raw);
    await SessionModel.updateOne({ _id: id, revokedAt: null }, { revokedAt: new Date() });
  } catch {
    /* already logged out */
  }
}

async function createAuthToken(userId: Types.ObjectId, type: 'invite' | 'reset', ttlHours: number) {
  await AuthTokenModel.updateMany({ userId, type, usedAt: null }, { usedAt: new Date() }); // invalidate older links
  const token = randomToken();
  await AuthTokenModel.create({
    userId,
    type,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + ttlHours * 3_600_000),
  });
  return token;
}

async function consumeAuthToken(token: string, type: 'invite' | 'reset') {
  const record = await AuthTokenModel.findOne({ tokenHash: sha256(token), type });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest(
      type === 'invite'
        ? 'This invite link is invalid or has expired. Ask your administrator to resend it.'
        : 'This reset link is invalid or has expired.',
    );
  }
  record.usedAt = new Date();
  await record.save();
  return record;
}

export async function sendInvite(user: UserDoc, inviterOrg: string): Promise<void> {
  const token = await createAuthToken(user._id, 'invite', INVITE_TTL_HOURS);
  await sendMail({
    to: user.email,
    ...inviteEmail({
      name: user.name,
      token,
      inviterOrg,
      roleLabel: ROLE_LABELS[user.role] ?? user.role,
    }),
  });
}

export async function acceptInvite(
  token: string,
  password: string,
  meta: ClientMeta,
): Promise<LoginResult> {
  const record = await consumeAuthToken(token, 'invite');
  const user = await UserModel.findById(record.userId);
  if (!user || user.status === 'disabled') throw badRequest('This account is no longer available.');
  user.passwordHash = await hashPassword(password);
  user.status = 'active';
  await user.save();
  await audit({
    action: 'auth.invite_accepted',
    entity: 'User',
    entityId: user._id,
    userId: String(user._id),
    labId: user.labId ? String(user.labId) : null,
  });
  return issueTokens(user, meta);
}

/** Always succeeds from the caller's point of view, so it can't be used to discover accounts. */
export async function forgotPassword(email: string): Promise<void> {
  const user = await UserModel.findOne({ email: email.toLowerCase(), status: 'active' });
  if (!user) return;
  const token = await createAuthToken(user._id, 'reset', RESET_TTL_HOURS);
  await sendMail({ to: user.email, ...resetEmail({ name: user.name, token }) });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const record = await consumeAuthToken(token, 'reset');
  const user = await UserModel.findById(record.userId);
  if (!user || user.status !== 'active') throw badRequest('This account is no longer available.');
  user.passwordHash = await hashPassword(password);
  user.failedLoginCount = 0;
  user.lockedUntil = undefined;
  await user.save();
  await SessionModel.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() }); // sign out everywhere
  await audit({
    action: 'auth.password_reset',
    entity: 'User',
    entityId: user._id,
    userId: String(user._id),
    labId: user.labId ? String(user.labId) : null,
  });
}
