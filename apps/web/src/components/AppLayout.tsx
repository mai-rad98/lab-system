import {
  AppShell,
  Avatar,
  Burger,
  Group,
  Menu,
  NavLink,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconChevronDown, IconLogout, IconTestPipe2 } from '@tabler/icons-react';
import { NavLink as RouterLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../app/auth';
import { NAV_BY_ROLE } from '../app/navigation';
import { NotificationBell } from './NotificationBell';

const ROLE_LABEL = {
  SUPER_ADMIN: 'Platform admin',
  LAB_ADMIN: 'Lab admin',
  SCIENTIST: 'Scientist',
  DOCTOR: 'Doctor',
} as const;

export function AppLayout() {
  const { user, logout } = useAuth();
  const [opened, { toggle, close }] = useDisclosure();
  const location = useLocation();
  const navigate = useNavigate();
  if (!user) return null;

  const items = NAV_BY_ROLE[user.role].filter((i) => !i.verifierOnly || user.canVerify);
  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="xs">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle navigation"
            />
            <IconTestPipe2 size={22} color="var(--mantine-color-teal-7)" />
            <Text fw={700}>Lab System</Text>
            {user.labName && (
              <Text c="dimmed" visibleFrom="sm">
                · {user.labName}
              </Text>
            )}
          </Group>
          <Group gap="xs">
            <NotificationBell />
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <UnstyledButton aria-label="Account menu">
                  <Group gap={8}>
                    <Avatar size="sm" color="teal" radius="xl">
                      {initials}
                    </Avatar>
                    <div style={{ lineHeight: 1.1 }}>
                      <Text size="sm" fw={500}>
                        {user.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {ROLE_LABEL[user.role]}
                        {user.canVerify ? ' · verifier' : ''}
                      </Text>
                    </div>
                    <IconChevronDown size={14} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{user.email}</Menu.Label>
                <Menu.Item
                  leftSection={<IconLogout size={16} />}
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                >
                  Log out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        {items.map((item) => (
          <NavLink
            key={item.path}
            component={RouterLink}
            to={item.path}
            label={item.label}
            leftSection={<item.icon size={18} stroke={1.6} />}
            active={
              location.pathname === item.path ||
              (item.path.split('/').length > 2 && location.pathname.startsWith(`${item.path}/`))
            }
            onClick={close}
            variant="light"
            color="teal"
          />
        ))}
      </AppShell.Navbar>

      <AppShell.Main bg="gray.0">
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
}
