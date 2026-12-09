import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../modules/auth/auth.service';
import { LabModel } from '../modules/labs/lab.model';
import { UserModel } from '../modules/users/user.model';
import type { Role } from '@lab/shared';

export const DOCS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../docs',
);
export const PASSWORD = 'Password1234';

let seq = 0;

export async function createLab(code?: string) {
  seq += 1;
  return LabModel.create({
    name: `Lab ${seq}`,
    code: code ?? `LB${seq}`,
    email: `lab${seq}@test.local`,
    phone: '+2673900000',
  });
}

export async function createUser(
  role: Role,
  opts: {
    labId?: string;
    canVerify?: boolean;
    status?: 'active' | 'invited' | 'disabled';
    email?: string;
  } = {},
) {
  seq += 1;
  return UserModel.create({
    name: `${role} ${seq}`,
    email: opts.email ?? `user${seq}@test.local`,
    role,
    labId: opts.labId ?? null,
    canVerify: opts.canVerify ?? false,
    status: opts.status ?? 'active',
    passwordHash: await hashPassword(PASSWORD),
  });
}

/** Extracts the token from the link in an invite/reset email. */
export function tokenFromEmail(html: string): string {
  const m = html.match(/token=([A-Za-z0-9_\-%]+)/);
  if (!m) throw new Error('no token in email');
  return decodeURIComponent(m[1]!);
}
