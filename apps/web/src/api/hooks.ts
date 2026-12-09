import { useQuery } from '@tanstack/react-query';
import type { CopayType, ResultField, RotationCycle, SampleType } from '@lab/shared';
import { api } from './client';

export interface Department {
  _id: string;
  name: string;
  code: string;
  description?: string;
  priority: number;
  active: boolean;
}

export interface LabTest {
  _id: string;
  name: string;
  code: string;
  description?: string;
  departmentId: string;
  tariffCodes: string[];
  sampleType: SampleType;
  container?: string;
  minVolumeMl?: number;
  turnaroundHours: number;
  cashPrice: number;
  resultFields: ResultField[];
  active: boolean;
}

export interface MedicalAid {
  _id: string;
  code: string;
  name: string;
  claimsEmail?: string;
  copay: { type: CopayType; value: number };
  requiresMemberNo: boolean;
  requiresIcd10: boolean;
  active: boolean;
  priceCount: number;
}

export interface StaffMember {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'LAB_ADMIN' | 'SCIENTIST';
  canVerify: boolean;
  status: 'invited' | 'active' | 'disabled';
  lastLoginAt?: string;
}

export interface Rotation {
  _id: string;
  name: string;
  cycle: RotationCycle;
  startDate: string;
  scientistIds: string[];
  departmentIds: string[];
  active: boolean;
}

export interface Assignment {
  _id: string;
  userId: string;
  departmentId: string;
  startDate: string;
  endDate: string | null;
  note?: string;
}

export interface Tariff {
  code: string;
  description: string;
  basePrice: number;
}

export interface Lab {
  _id: string;
  name: string;
  code: string;
  email: string;
  phone: string;
  address?: { line1?: string; line2?: string; city?: string };
  banking?: Record<string, string | undefined>;
  practiceNumbers: { medicalAidCode: string; number: string }[];
  settings: {
    vatRate: number;
    invoiceDueDays: number;
    invoiceTrigger: 'reception' | 'verification' | 'report';
    requireSecondVerifier: boolean;
    repeatTestWarningDays: number;
  };
}

export const useLab = () =>
  useQuery({
    queryKey: ['lab'],
    queryFn: () => api<{ lab: Lab }>('/labs/current').then((r) => r.lab),
  });

export const useDepartments = () =>
  useQuery({
    queryKey: ['departments'],
    queryFn: () => api<{ items: Department[] }>('/departments').then((r) => r.items),
  });

export const useTests = () =>
  useQuery({
    queryKey: ['tests'],
    queryFn: () => api<{ items: LabTest[] }>('/tests').then((r) => r.items),
  });

export const useMedicalAids = () =>
  useQuery({
    queryKey: ['medicalAids'],
    queryFn: () => api<{ items: MedicalAid[] }>('/medical-aids').then((r) => r.items),
  });

export const useStaff = () =>
  useQuery({
    queryKey: ['staff'],
    queryFn: () => api<{ items: StaffMember[] }>('/staff').then((r) => r.items),
  });

export const useRotations = () =>
  useQuery({
    queryKey: ['rotations'],
    queryFn: () => api<{ items: Rotation[] }>('/rotations').then((r) => r.items),
  });

export const useAssignments = () =>
  useQuery({
    queryKey: ['assignments'],
    queryFn: () => api<{ items: Assignment[] }>('/assignments').then((r) => r.items),
  });

/** Lookup helper: id → item. */
export function byId<T extends { _id: string }>(items: T[] | undefined): Map<string, T> {
  return new Map((items ?? []).map((i) => [i._id, i]));
}
