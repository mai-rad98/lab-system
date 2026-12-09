import type { QualityCheck, RequestStatus, SampleStatus, Urgency } from '@lab/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { Catalogue } from './doctor';

export interface RequestRow {
  _id: string;
  requestNo: string;
  labId: string;
  labName?: string;
  source: 'electronic' | 'scanned';
  status: RequestStatus;
  urgency: Urgency;
  requestDate: string;
  createdAt: string;
  patient?: {
    firstName?: string;
    lastName?: string;
    dateOfBirth?: string;
    sex?: 'M' | 'F';
    omang?: string;
    passportNo?: string;
    phone?: string;
    email?: string;
    address?: string;
  };
  patientNameHint?: string;
  billing?: {
    type?: 'medical_aid' | 'cash';
    medicalAidId?: string;
    medicalAidCode?: string;
    medicalAidName?: string;
    memberNo?: string;
    mainMemberName?: string;
    dependantCode?: string;
  };
  tests: { testId: string; code: string; name: string }[];
  icd10Codes: { code: string; description: string }[];
  clinicalNotes?: string;
  note?: string;
  scannedFileId?: string;
  doctor?: { name: string; practiceName?: string; phone?: string };
  statusHistory?: {
    status: RequestStatus;
    at: string;
    by?: { name: string; role: string } | string;
    note?: string;
  }[];
}

export interface FileMeta {
  _id: string;
  originalName: string;
  mimeType: string;
  size: number;
}

export const patientName = (r: RequestRow) =>
  r.patient?.lastName
    ? `${r.patient.firstName} ${r.patient.lastName}`
    : r.patientNameHint
      ? `${r.patientNameHint} (from scan)`
      : 'Not captured yet';

export interface SampleRow {
  _id: string;
  sampleId: string;
  requestId: string;
  patientId?: string;
  sampleType: string;
  name: string;
  container?: string;
  volume: number;
  volumeUnit: string;
  tests: { testId: string; code: string; name: string }[];
  status: SampleStatus;
  collectedAt: string;
  collectedBy?: { name: string } | string;
  replaces?: string[];
  reception?: {
    receivedAt?: string;
    receivedBy?: { name: string } | string;
    labelOk?: boolean;
    checks?: QualityCheck[];
    reason?: string;
  };
  request?: Pick<RequestRow, '_id' | 'requestNo' | 'urgency' | 'status' | 'patient'>;
}

export interface PatientRecord {
  _id: string;
  patientNo: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  sex: 'M' | 'F';
  omang?: string;
  passportNo?: string;
  phone: string;
  email?: string;
  address?: string;
  medicalAid?: {
    medicalAidId?: string;
    medicalAidCode?: string;
    memberNo?: string;
    mainMemberName?: string;
    dependantCode?: string;
  };
  createdAt: string;
  matchedOn?: ('omang' | 'name_dob' | 'phone')[];
}

export interface LabRequestDetail {
  request: RequestRow & { patientId?: string; cancelReason?: string };
  file: FileMeta | null;
  doctor: {
    name: string;
    email: string;
    phone: string;
    clinic: string;
    practiceName: string;
    hpcbNumber?: string;
    practiceNumbers: { medicalAidCode: string; number: string }[];
  } | null;
  samples: SampleRow[];
  patient: Pick<PatientRecord, '_id' | 'patientNo' | 'firstName' | 'lastName'> | null;
  testsAwaitingSample: RequestRow['tests'];
}

export interface TestHistory {
  windowDays: number;
  warnings: {
    testId: string;
    code: string;
    name: string;
    requestNo: string;
    requestDate: string;
    daysAgo: number;
  }[];
  items: {
    _id: string;
    requestNo: string;
    requestDate: string;
    status: RequestStatus;
    doctorName?: string;
    tests: { testId: string; code: string; name: string; matches: boolean }[];
  }[];
}

export const useLabRequest = (id: string | undefined) =>
  useQuery({
    queryKey: ['requests', 'detail', id],
    queryFn: () => api<LabRequestDetail>(`/requests/${id}`),
    enabled: !!id,
  });

/** The lab's own orderable catalogue (same shape as the doctor's). */
export const useLabCatalogue = () =>
  useQuery({
    queryKey: ['requests', 'catalogue'],
    queryFn: () => api<Catalogue>('/requests/catalogue'),
  });

export const fullName = (p?: { firstName?: string; lastName?: string } | null) =>
  p ? `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() : '';
