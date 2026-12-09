import type { Request } from 'express';
import { forbidden } from './errors';

/** The logged-in user's lab id (throws for users without a lab). */
export function labIdOf(req: Request): string {
  const labId = req.user?.labId;
  if (!labId) throw forbidden('This action is only available to lab staff');
  return labId;
}

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
