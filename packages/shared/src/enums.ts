export const ROLES = ['SUPER_ADMIN', 'LAB_ADMIN', 'SCIENTIST', 'DOCTOR'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Roles that belong to a lab (must carry a labId). */
export const LAB_ROLES: readonly Role[] = ['LAB_ADMIN', 'SCIENTIST'];

export const REQUEST_STATUSES = [
  'SUBMITTED',
  'PENDING_CAPTURE',
  'CAPTURED',
  'COLLECTED',
  'RECEIVED',
  'REJECTED',
  'IN_PROGRESS',
  'RESULTED',
  'VERIFIED',
  'REPORTED',
  'CANCELLED',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Allowed status transitions for a test request. */
export const REQUEST_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  SUBMITTED: ['PENDING_CAPTURE', 'CAPTURED', 'CANCELLED'],
  PENDING_CAPTURE: ['CAPTURED', 'CANCELLED'],
  CAPTURED: ['COLLECTED', 'CANCELLED'],
  COLLECTED: ['RECEIVED', 'REJECTED'],
  REJECTED: ['COLLECTED', 'CANCELLED'],
  RECEIVED: ['IN_PROGRESS'],
  IN_PROGRESS: ['RESULTED'],
  RESULTED: ['IN_PROGRESS', 'VERIFIED'],
  VERIFIED: ['REPORTED'],
  REPORTED: [],
  CANCELLED: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return REQUEST_TRANSITIONS[from].includes(to);
}

export const COPAY_TYPES = ['none', 'percent', 'fixed'] as const;
export type CopayType = (typeof COPAY_TYPES)[number];

export const SEXES = ['M', 'F'] as const;
export type Sex = (typeof SEXES)[number];
