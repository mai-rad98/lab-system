import { Button, Center, Stack, Text, Title } from '@mantine/core';
import type { Role } from '@lab/shared';
import type { ReactNode } from 'react';
import { createBrowserRouter, Link, type RouteObject } from 'react-router';
import { AppLayout } from '../components/AppLayout';
import { ComingSoon } from '../components/ComingSoon';
import { AnonymousOnly, HomeRedirect, RequireRole } from '../components/guards';
import { LabsPage } from '../pages/admin/LabsPage';
import { AcceptInvitePage } from '../pages/auth/AcceptInvitePage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { AuditLogPage } from '../pages/lab/AuditLogPage';
import { DoctorsPage } from '../pages/lab/DoctorsPage';
import { RequestDetailPage } from '../pages/lab/RequestDetailPage';
import { RequestsPage } from '../pages/lab/RequestsPage';
import { CapturePage } from '../pages/lab/CapturePage';
import { PatientDetailPage } from '../pages/lab/PatientDetailPage';
import { PatientsPage } from '../pages/lab/PatientsPage';
import { SamplesPage } from '../pages/lab/SamplesPage';
import { DoctorProfilePage } from '../pages/doctor/DoctorProfilePage';
import { DoctorRequestDetailPage } from '../pages/doctor/DoctorRequestDetailPage';
import { DoctorRequestsPage } from '../pages/doctor/DoctorRequestsPage';
import { NewRequestPage } from '../pages/doctor/NewRequestPage';
import { SettingsPage } from '../pages/lab/settings/SettingsPage';
import { NAV_BY_ROLE } from './navigation';

/** Pages that exist today; every other nav item renders a "coming in phase N" placeholder. */
const BUILT: Record<string, ReactNode> = {
  '/admin/labs': <LabsPage />,
  '/lab/audit': <AuditLogPage />,
  '/lab/settings': <SettingsPage />,
  '/lab/requests': <RequestsPage />,
  '/lab/doctors': <DoctorsPage />,
  '/lab/patients': <PatientsPage />,
  '/lab/samples': <SamplesPage />,
  '/doctor': <DoctorRequestsPage />,
  '/doctor/requests/new': <NewRequestPage />,
  '/doctor/profile': <DoctorProfilePage />,
};

/** Extra child routes not in the navigation (e.g. tabs). */
const EXTRA_CHILDREN: Partial<Record<Role, RouteObject[]>> = {
  LAB_ADMIN: [
    { path: 'settings/:tab', element: <SettingsPage /> },
    { path: 'requests/:id', element: <RequestDetailPage /> },
    { path: 'requests/:id/capture', element: <CapturePage /> },
    { path: 'patients/:id', element: <PatientDetailPage /> },
  ],
  DOCTOR: [{ path: 'requests/:id', element: <DoctorRequestDetailPage /> }],
};

function roleSection(role: Role, base: string): RouteObject {
  return {
    path: base,
    element: (
      <RequireRole roles={[role]}>
        <AppLayout />
      </RequireRole>
    ),
    children: [
      ...(NAV_BY_ROLE[role].map((item) => ({
        path: item.path === base ? undefined : item.path.slice(base.length + 1),
        index: item.path === base,
        element: BUILT[item.path] ?? <ComingSoon title={item.label} phase={item.phase} />,
      })) as RouteObject[]),
      ...(EXTRA_CHILDREN[role] ?? []),
    ],
  };
}

function NotFound() {
  return (
    <Center h="100vh">
      <Stack align="center">
        <Title order={2}>Page not found</Title>
        <Text c="dimmed">The page you are looking for doesn't exist.</Text>
        <Button component={Link} to="/" color="teal">
          Go home
        </Button>
      </Stack>
    </Center>
  );
}

export const router = createBrowserRouter([
  { path: '/', element: <HomeRedirect /> },
  {
    path: '/login',
    element: (
      <AnonymousOnly>
        <LoginPage />
      </AnonymousOnly>
    ),
  },
  {
    path: '/forgot-password',
    element: (
      <AnonymousOnly>
        <ForgotPasswordPage />
      </AnonymousOnly>
    ),
  },
  { path: '/accept-invite', element: <AcceptInvitePage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  roleSection('SUPER_ADMIN', '/admin'),
  roleSection('LAB_ADMIN', '/lab'),
  roleSection('SCIENTIST', '/scientist'),
  roleSection('DOCTOR', '/doctor'),
  { path: '*', element: <NotFound /> },
]);
