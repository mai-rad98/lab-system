import { AsyncLocalStorage } from 'node:async_hooks';
import type { Role } from '@lab/shared';

/**
 * Per-request context. The tenant plugin reads labId from here so every query on a
 * lab-scoped collection is automatically restricted to the current lab.
 */
export interface RequestContext {
  userId?: string;
  role?: Role;
  labId?: string;
  ip?: string;
  /** System work (seeds, jobs, super-admin tooling) may cross labs explicitly. */
  system?: boolean;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function getContext(): RequestContext | undefined {
  return storage.getStore();
}

/**
 * Run as a specific lab (seeding, background jobs, tests).
 * The result is awaited *inside* the context: Mongoose queries are lazy, so returning an
 * un-awaited Query would otherwise execute later, outside the lab context.
 */
export function runAsLab<T>(labId: string, fn: () => T): Promise<Awaited<T>> {
  return storage.run(
    { ...getContext(), labId, system: false },
    async (): Promise<Awaited<T>> => await fn(),
  );
}

/** Run with tenant filtering disabled. Use sparingly and never from user-driven code paths. */
export function runAsSystem<T>(fn: () => T): Promise<Awaited<T>> {
  return storage.run(
    { ...getContext(), system: true },
    async (): Promise<Awaited<T>> => await fn(),
  );
}
