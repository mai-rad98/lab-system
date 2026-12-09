import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export interface DoctorProfile {
  _id: string;
  name: string;
  email: string;
  phone: string;
  clinic: string;
  practiceName: string;
  hpcbNumber?: string;
  practiceNumbers: { medicalAidCode: string; number: string }[];
  labs: {
    labId: string;
    status: 'active' | 'inactive';
    name: string;
    code: string;
    phone?: string;
    acceptingRequests: boolean;
  }[];
}

export interface Catalogue {
  departments: { _id: string; name: string; code: string }[];
  tests: {
    _id: string;
    name: string;
    code: string;
    departmentId: string;
    sampleType: string;
    minVolumeMl?: number;
    container?: string;
    turnaroundHours: number;
    description?: string;
  }[];
  medicalAids: {
    _id: string;
    code: string;
    name: string;
    requiresMemberNo: boolean;
    requiresIcd10: boolean;
  }[];
}

export const useDoctorMe = () =>
  useQuery({
    queryKey: ['doctor', 'me'],
    queryFn: () => api<{ doctor: DoctorProfile }>('/doctor/me').then((r) => r.doctor),
  });

export const useCatalogue = (labId: string | null) =>
  useQuery({
    queryKey: ['doctor', 'catalogue', labId],
    queryFn: () => api<Catalogue>(`/doctor/labs/${labId}/catalogue`),
    enabled: !!labId,
  });
