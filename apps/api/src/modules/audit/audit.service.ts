import { getContext } from '../../lib/context';
import { logger } from '../../lib/logger';
import { AuditLogModel } from './audit.model';

const SENSITIVE = new Set(['passwordHash', 'password', 'tokenHash']);

function scrub(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const obj =
    typeof (value as { toObject?: () => unknown }).toObject === 'function'
      ? (value as { toObject: () => Record<string, unknown> }).toObject()
      : (value as Record<string, unknown>);
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !SENSITIVE.has(k)));
}

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | { toString(): string };
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
  /** Override the context lab/user (e.g. login, where context isn't set yet). */
  labId?: string | null;
  userId?: string | null;
}

/** Records an audit entry using the current request context. Never throws into the caller. */
export async function audit(entry: AuditEntry): Promise<void> {
  const ctx = getContext();
  try {
    await AuditLogModel.create({
      labId: entry.labId !== undefined ? entry.labId : (ctx?.labId ?? null),
      userId: entry.userId !== undefined ? entry.userId : (ctx?.userId ?? null),
      role: ctx?.role,
      ip: ctx?.ip,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId?.toString(),
      before: scrub(entry.before),
      after: scrub(entry.after),
      meta: entry.meta,
    });
  } catch (err) {
    logger.error(
      { err, entry: { action: entry.action, entity: entry.entity } },
      'audit write failed',
    );
  }
}
