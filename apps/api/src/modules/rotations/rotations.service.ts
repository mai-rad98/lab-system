import { addDays, generateRoster, maxDate, minDate, type RotationInput } from '@lab/shared';
import { badRequest } from '../../lib/errors';
import { DepartmentModel } from '../departments/department.model';
import { UserModel } from '../users/user.model';
import { RotationModel, StaffAssignmentModel } from './rotation.models';

const OPEN_END = '9999-12-31';

export interface DutyEntry {
  scientistId: string;
  departmentId: string;
  startDate: string;
  endDate: string;
  source: 'rotation' | 'manual';
  rotationId?: string;
  assignmentId?: string;
}

interface Range {
  startDate: string;
  endDate: string;
}

/** Removes the parts of `range` covered by any of `cuts`. */
function subtract(range: Range, cuts: Range[]): Range[] {
  let pieces = [range];
  for (const cut of cuts) {
    pieces = pieces.flatMap((p) => {
      if (cut.endDate < p.startDate || cut.startDate > p.endDate) return [p];
      const out: Range[] = [];
      if (cut.startDate > p.startDate)
        out.push({ startDate: p.startDate, endDate: addDays(cut.startDate, -1) });
      if (cut.endDate < p.endDate)
        out.push({ startDate: addDays(cut.endDate, 1), endDate: p.endDate });
      return out;
    });
  }
  return pieces;
}

/**
 * Who works in which department between `from` and `to` (inclusive).
 * Manual assignments override rotations on the dates they cover. Disabled staff are left out.
 * Must run inside a lab context (tenant plugin).
 */
export async function buildRoster(labId: string, from: string, to: string): Promise<DutyEntry[]> {
  const [rotations, assignments, activeScientists] = await Promise.all([
    RotationModel.find({ active: true, startDate: { $lte: to } }).lean(),
    StaffAssignmentModel.find({
      startDate: { $lte: to },
      $or: [{ endDate: null }, { endDate: { $gte: from } }],
    }).lean(),
    UserModel.find({ labId, role: 'SCIENTIST', status: { $ne: 'disabled' } }).distinct('_id'),
  ]);
  const active = new Set(activeScientists.map(String));

  const manual: DutyEntry[] = assignments
    .filter((a) => active.has(String(a.userId)))
    .map((a) => ({
      scientistId: String(a.userId),
      departmentId: String(a.departmentId),
      startDate: maxDate(a.startDate, from),
      endDate: minDate(a.endDate ?? OPEN_END, to),
      source: 'manual' as const,
      assignmentId: String(a._id),
    }));

  const manualBy = new Map<string, Range[]>();
  for (const m of manual) manualBy.set(m.scientistId, [...(manualBy.get(m.scientistId) ?? []), m]);

  const fromRotations: DutyEntry[] = rotations.flatMap((r) =>
    generateRoster(
      {
        cycle: r.cycle,
        startDate: r.startDate,
        scientistIds: r.scientistIds.map(String),
        departmentIds: r.departmentIds.map(String),
      },
      from,
      to,
    )
      .filter((e) => active.has(e.scientistId))
      .flatMap((e) =>
        subtract(e, manualBy.get(e.scientistId) ?? []).map((piece) => ({
          scientistId: e.scientistId,
          departmentId: e.departmentId,
          ...piece,
          source: 'rotation' as const,
          rotationId: String(r._id),
        })),
      ),
  );

  return [...manual, ...fromRotations].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.scientistId.localeCompare(b.scientistId),
  );
}

/** Scientists on duty in a department on a date (used to route work notifications in phase 5). */
export async function scientistsOnDuty(
  labId: string,
  departmentId: string,
  date: string,
): Promise<string[]> {
  const roster = await buildRoster(labId, date, date);
  return [
    ...new Set(roster.filter((e) => e.departmentId === departmentId).map((e) => e.scientistId)),
  ];
}

/** Departments a scientist works in on a date. */
export async function departmentsForScientist(
  labId: string,
  scientistId: string,
  date: string,
): Promise<string[]> {
  const roster = await buildRoster(labId, date, date);
  return [
    ...new Set(roster.filter((e) => e.scientistId === scientistId).map((e) => e.departmentId)),
  ];
}

/** Scientists must be active lab scientists; departments must be active; a scientist may be on only one active rotation. */
export async function validateRotation(labId: string, input: RotationInput, excludeId?: string) {
  const scientists = await UserModel.countDocuments({
    _id: { $in: input.scientistIds },
    labId,
    role: 'SCIENTIST',
    status: { $ne: 'disabled' },
  });
  if (scientists !== input.scientistIds.length)
    throw badRequest('Every person in a rotation must be an active scientist in this lab');

  const departments = await DepartmentModel.countDocuments({
    _id: { $in: input.departmentIds },
    active: true,
  });
  if (departments !== input.departmentIds.length)
    throw badRequest('Every department in a rotation must be an active department of this lab');

  if (input.active) {
    const clash = await RotationModel.findOne({
      active: true,
      scientistIds: { $in: input.scientistIds },
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).lean();
    if (clash)
      throw badRequest(
        `Some of these scientists are already on the active rotation "${clash.name}"`,
      );
  }
}
