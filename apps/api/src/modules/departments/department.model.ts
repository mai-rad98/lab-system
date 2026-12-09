import { Schema, model, type InferSchemaType } from 'mongoose';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/**
 * A laboratory department (Haematology, Chemistry, Microbiology…).
 * `priority` is the lab's processing order: when a sample needs several departments,
 * the lowest priority number goes first (used for routing in phase 5).
 */
const departmentSchema = new Schema(
  {
    labId: tenantField,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: String,
    priority: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
departmentSchema.plugin(tenantPlugin);
departmentSchema.index({ labId: 1, code: 1 }, { unique: true });
departmentSchema.index({ labId: 1, priority: 1 });

export type Department = InferSchemaType<typeof departmentSchema>;
export const DepartmentModel = model('Department', departmentSchema);
