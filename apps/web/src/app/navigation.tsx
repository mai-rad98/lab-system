import type { Role } from '@lab/shared';
import {
  IconBuildingHospital,
  IconClipboardList,
  IconDashboard,
  IconFileInvoice,
  IconFilePlus,
  IconFlask,
  IconHistory,
  IconReportMedical,
  IconSettings,
  IconStethoscope,
  IconTestPipe,
  IconUserCheck,
  IconUserCircle,
  IconUsers,
  type Icon,
} from '@tabler/icons-react';

export interface NavItem {
  label: string;
  path: string;
  icon: Icon;
  /** Build phase that delivers this page (shown on placeholders). */
  phase?: number;
  verifierOnly?: boolean;
}

export const HOME_BY_ROLE: Record<Role, string> = {
  SUPER_ADMIN: '/admin/labs',
  LAB_ADMIN: '/lab',
  SCIENTIST: '/scientist',
  DOCTOR: '/doctor',
};

export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  SUPER_ADMIN: [{ label: 'Labs', path: '/admin/labs', icon: IconBuildingHospital }],
  LAB_ADMIN: [
    { label: 'Dashboard', path: '/lab', icon: IconDashboard, phase: 8 },
    { label: 'Requests', path: '/lab/requests', icon: IconClipboardList },
    { label: 'Patients', path: '/lab/patients', icon: IconUsers, phase: 4 },
    { label: 'Samples', path: '/lab/samples', icon: IconTestPipe, phase: 4 },
    { label: 'Invoices & claims', path: '/lab/invoices', icon: IconFileInvoice, phase: 7 },
    { label: 'Doctors', path: '/lab/doctors', icon: IconStethoscope },
    { label: 'Settings', path: '/lab/settings', icon: IconSettings },
    { label: 'Audit log', path: '/lab/audit', icon: IconHistory },
  ],
  SCIENTIST: [
    { label: 'My worklist', path: '/scientist', icon: IconFlask, phase: 5 },
    {
      label: 'Verification',
      path: '/scientist/verify',
      icon: IconUserCheck,
      phase: 5,
      verifierOnly: true,
    },
  ],
  DOCTOR: [
    { label: 'My requests', path: '/doctor', icon: IconClipboardList },
    { label: 'New request', path: '/doctor/requests/new', icon: IconFilePlus },
    { label: 'Results', path: '/doctor/results', icon: IconReportMedical, phase: 6 },
    { label: 'Profile', path: '/doctor/profile', icon: IconUserCircle },
  ],
};
