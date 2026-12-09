import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@lab/shared';
import { runWithContext } from '../lib/context';
import { forbidden, unauthorized } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';
import { UserModel } from '../modules/users/user.model';

export interface AuthedUser {
  id: string;
  role: Role;
  labId: string | null;
  canVerify: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthedUser;
  }
}

/**
 * Verifies the Bearer access token, re-checks the user is still active, then runs the rest of
 * the request inside a context carrying userId/role/labId (used by the tenant plugin and audit).
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();

  let payload;
  try {
    payload = verifyAccessToken(header.slice(7));
  } catch {
    throw unauthorized('Session expired, please log in again');
  }

  const user = await UserModel.findById(payload.sub).select('role labId status canVerify').lean();
  if (!user || user.status !== 'active') throw unauthorized('Account is not active');

  req.user = {
    id: String(user._id),
    role: user.role,
    labId: user.labId ? String(user.labId) : null,
    canVerify: user.canVerify,
  };

  runWithContext(
    { userId: req.user.id, role: req.user.role, labId: req.user.labId ?? undefined, ip: req.ip },
    next,
  );
}

/** Allow only the given roles. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Only scientists flagged as authorised verifiers (or pathologists). */
export function requireVerifier(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw unauthorized();
  if (req.user.role !== 'SCIENTIST' || !req.user.canVerify) {
    throw forbidden('Only authorised scientists can verify results');
  }
  next();
}
