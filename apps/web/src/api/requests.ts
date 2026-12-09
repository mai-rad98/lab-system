import type { RequestStatus, Urgency } from '@lab/shared';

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
