import { Center, Loader } from '@mantine/core';
import type { Role } from '@lab/shared';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../app/auth';
import { HOME_BY_ROLE } from '../app/navigation';

export function FullPageLoader() {
  return (
    <Center h="100vh">
      <Loader color="teal" />
    </Center>
  );
}

/** Logged-in users with one of the given roles only. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  return <>{children}</>;
}

/** Pages like /login: send logged-in users to their home page. */
export function AnonymousOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  return <>{children}</>;
}

export function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}
