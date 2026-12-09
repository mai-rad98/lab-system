import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROTATION_CYCLES } from '@lab/shared';
import { tenantField, tenantPlugin } from '../../db/plugins/tenant';

/**
 * A rotation rule. Rosters are calculated from the rule when needed (see rotations.service),
 * so nothing has to be generated ahead of time and edits take effect immediately.
 */
const rotationSchema = new Schema(
  {
    labId: tenantField,
    name: { type: String, required: true, trim: true },
    cycle: { type: String, enum: ROTATION_CYCLES, required: true },
    startDate: { type: String, required: true }, // YYYY-MM-DD
    scientistIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    departmentIds: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
rotationSchema.plugin(tenantPlugin);

/**
 * A manual assignment of a scientist to a department. Overrides any rotation for its dates.
 * endDate null = permanent (typical for small labs without rotations).
 */
const assignmentSchema = new Schema(
  {
    labId: tenantField,
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    startDate: { type: String, required: true },
    endDate: { type: String, default: null },
    note: String,
  },
  { timestamps: true },
);
assignmentSchema.plugin(tenantPlugin);

export type Rotation = InferSchemaType<typeof rotationSchema>;
export type StaffAssignment = InferSchemaType<typeof assignmentSchema>;
export const RotationModel = model('Rotation', rotationSchema);
export const StaffAssignmentModel = model('StaffAssignment', assignmentSchema);
