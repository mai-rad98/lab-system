import { Stack, Tabs, Text, Title } from '@mantine/core';
import {
  IconBuilding,
  IconCalendarRepeat,
  IconCategory,
  IconFlask,
  IconShieldCheck,
  IconUsers,
} from '@tabler/icons-react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { DepartmentsTab } from './DepartmentsTab';
import { LabProfileTab } from './LabProfileTab';
import { MedicalAidsTab } from './MedicalAidsTab';
import { RotationsTab } from './RotationsTab';
import { StaffTab } from './StaffTab';
import { TestsTab } from './TestsTab';

const TABS = [
  { value: 'profile', label: 'Lab profile', icon: IconBuilding, element: <LabProfileTab /> },
  { value: 'departments', label: 'Departments', icon: IconCategory, element: <DepartmentsTab /> },
  { value: 'tests', label: 'Test catalogue', icon: IconFlask, element: <TestsTab /> },
  {
    value: 'medical-aids',
    label: 'Medical aids',
    icon: IconShieldCheck,
    element: <MedicalAidsTab />,
  },
  { value: 'staff', label: 'Staff', icon: IconUsers, element: <StaffTab /> },
  { value: 'rotations', label: 'Rotations', icon: IconCalendarRepeat, element: <RotationsTab /> },
] as const;

export function SettingsPage() {
  const { tab } = useParams();
  const navigate = useNavigate();
  if (!tab) return <Navigate to="/lab/settings/profile" replace />;
  if (!TABS.some((t) => t.value === tab)) return <Navigate to="/lab/settings/profile" replace />;

  return (
    <Stack>
      <div>
        <Title order={2}>Settings</Title>
        <Text c="dimmed" size="sm">
          Set up your lab before you start receiving requests
        </Text>
      </div>
      <Tabs value={tab} onChange={(v) => v && navigate(`/lab/settings/${v}`)} keepMounted={false}>
        <Tabs.List mb="md">
          {TABS.map((t) => (
            <Tabs.Tab key={t.value} value={t.value} leftSection={<t.icon size={16} />}>
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {TABS.map((t) => (
          <Tabs.Panel key={t.value} value={t.value}>
            {t.element}
          </Tabs.Panel>
        ))}
      </Tabs>
    </Stack>
  );
}
