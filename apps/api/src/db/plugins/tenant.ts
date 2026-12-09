import { Schema, Types, type Query, type Aggregate } from 'mongoose';
import { getContext } from '../../lib/context';
import { AppError } from '../../lib/errors';

const QUERY_OPS = [
  'find',
  'findOne',
  'countDocuments',
  'distinct',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
] as const;

/**
 * Declare `labId: tenantField` in each tenant schema so TypeScript infers the field;
 * the plugin adds it anyway if a schema forgets.
 */
export const tenantField = {
  type: Schema.Types.ObjectId,
  ref: 'Lab',
  required: true,
  index: true,
} as const;

const mismatch = () =>
  new AppError(403, 'Cannot write data belonging to another lab', 'TENANT_MISMATCH');

/** Returns the current lab id, null for explicit system context, or throws when context is missing. */
function currentLabId(): string | null {
  const ctx = getContext();
  if (ctx?.system) return null;
  if (!ctx?.labId) {
    throw new AppError(
      500,
      'Lab-scoped data accessed without a lab context',
      'TENANT_CONTEXT_MISSING',
    );
  }
  return ctx.labId;
}

/**
 * Multi-tenancy guard. Adds a required, indexed `labId` and forces every query, update,
 * delete, aggregate and insert onto the lab in the current request context.
 * Accessing the model with no lab context throws, so data can never leak between labs by omission.
 * Code that legitimately crosses labs must opt in with runAsSystem().
 */
export function tenantPlugin(schema: Schema) {
  if (!schema.path('labId')) schema.add({ labId: tenantField });

  for (const op of QUERY_OPS) {
    schema.pre(op as 'find', function (this: Query<unknown, unknown>) {
      const labId = currentLabId();
      if (labId) this.where({ labId: new Types.ObjectId(labId) });
    });
  }

  schema.pre('aggregate', function (this: Aggregate<unknown>) {
    const labId = currentLabId();
    if (labId) this.pipeline().unshift({ $match: { labId: new Types.ObjectId(labId) } });
  });

  schema.pre('validate', function () {
    const labId = currentLabId();
    if (!labId) return; // system context: caller sets labId explicitly
    const existing = this.get('labId');
    if (existing && String(existing) !== labId) throw mismatch();
    this.set('labId', labId);
  });

  schema.pre('insertMany', function (docs: Record<string, unknown> | Record<string, unknown>[]) {
    const labId = currentLabId();
    if (!labId) return;
    for (const d of Array.isArray(docs) ? docs : [docs]) {
      if (d.labId && String(d.labId) !== labId) throw mismatch();
      d.labId = new Types.ObjectId(labId);
    }
  });

  schema.pre('bulkWrite', function () {
    if (getContext()?.system) return;
    throw new AppError(
      500,
      'bulkWrite bypasses tenant checks; use insertMany/updateMany, or runAsSystem with explicit labIds',
      'TENANT_UNSAFE_OP',
    );
  });
}
