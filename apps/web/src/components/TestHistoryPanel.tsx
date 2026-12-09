import { Alert, Badge, Group, Paper, Stack, Table, Text } from '@mantine/core';
import { IconAlertTriangle, IconHistory } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api } from '../api/client';
import type { TestHistory } from '../api/requests';
import { StatusBadge } from './StatusBadge';

/** Earlier requests for the patient with any of the chosen tests, and repeat-order warnings. */
export function TestHistoryPanel({
  patientId,
  testIds,
  excludeRequestId,
}: {
  patientId: string | null;
  testIds: string[];
  excludeRequestId?: string;
}) {
  const params = new URLSearchParams({ testIds: testIds.join(',') });
  if (excludeRequestId) params.set('excludeRequestId', excludeRequestId);
  const { data } = useQuery({
    queryKey: ['patients', patientId, 'test-history', params.toString()],
    queryFn: () => api<TestHistory>(`/patients/${patientId}/test-history?${params}`),
    enabled: !!patientId && testIds.length > 0,
  });

  if (!patientId)
    return (
      <Group gap={6}>
        <IconHistory size={16} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          Test history appears here once the request is linked to an existing patient.
        </Text>
      </Group>
    );
  if (!data || !testIds.length) return null;

  return (
    <Stack gap="xs">
      {data.warnings.length > 0 && (
        <Alert color="yellow" icon={<IconAlertTriangle size={18} />} title="Possible repeat tests">
          <Stack gap={2}>
            {data.warnings.map((w) => (
              <Text key={w.testId} size="sm">
                <strong>{w.name}</strong> was already requested{' '}
                {w.daysAgo === 0 ? 'today' : `${w.daysAgo} day${w.daysAgo === 1 ? '' : 's'} ago`} (
                {w.requestNo}). Check with the doctor before repeating it.
              </Text>
            ))}
            <Text size="xs" c="dimmed">
              Warning window: {data.windowDays} days (change in Settings → Lab profile).
            </Text>
          </Stack>
        </Alert>
      )}
      {data.items.length > 0 ? (
        <Paper withBorder radius="sm">
          <Table verticalSpacing={4} fz="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Earlier request</Table.Th>
                <Table.Th>Date</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Tests</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.items.slice(0, 6).map((r) => (
                <Table.Tr key={r._id}>
                  <Table.Td>{r.requestNo}</Table.Td>
                  <Table.Td>{dayjs(r.requestDate).format('D MMM YYYY')}</Table.Td>
                  <Table.Td>{r.doctorName}</Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {r.tests.map((t) => (
                        <Badge
                          key={t.testId}
                          size="xs"
                          variant={t.matches ? 'filled' : 'light'}
                          color={t.matches ? 'orange' : 'gray'}
                        >
                          {t.code}
                        </Badge>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge status={r.status} size="xs" />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      ) : (
        <Text size="xs" c="dimmed">
          This patient has not had any of these tests at the lab before.
        </Text>
      )}
    </Stack>
  );
}
