import {
  Alert,
  Button,
  Group,
  Pagination,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { REQUEST_STATUS_LABELS, REQUEST_STATUSES } from '@lab/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type Paged } from '../../api/client';
import { patientName, type RequestRow } from '../../api/requests';
import { useAuth } from '../../app/auth';
import { applyApiError } from '../../components/formError';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

const LIMIT = 20;

export function DoctorRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status) params.set('status', status);
  if (debounced) params.set('q', debounced);
  const { data, error, isLoading } = useQuery({
    queryKey: ['doctor', 'requests', status, debounced, page],
    queryFn: () => api<Paged<RequestRow>>(`/doctor/requests?${params}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Stack>
      <Group justify="space-between">
        <div>
          <Title order={2}>Welcome, {user?.name}</Title>
          <Text c="dimmed" size="sm">
            Your test requests and their progress. Results and analytics arrive in later phases.
          </Text>
        </div>
        <Button
          component={Link}
          to="/doctor/requests/new"
          leftSection={<IconPlus size={16} />}
          color="teal"
        >
          New request
        </Button>
      </Group>
      <Group>
        <TextInput
          placeholder="Patient or request number"
          leftSection={<IconSearch size={16} />}
          value={q}
          onChange={(e) => {
            setQ(e.currentTarget.value);
            setPage(1);
          }}
          w={280}
        />
        <Select
          placeholder="Any status"
          data={REQUEST_STATUSES.map((s) => ({ value: s, label: REQUEST_STATUS_LABELS[s] }))}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          clearable
          w={220}
        />
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={720}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Request</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Lab</Table.Th>
                <Table.Th>Tests</Table.Th>
                <Table.Th>Sent</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed">Loading…</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed">No requests yet. Send your first one with “New request”.</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((r) => (
                <Table.Tr
                  key={r._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/doctor/requests/${r._id}`)}
                >
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm" fw={500}>
                        {r.requestNo}
                      </Text>
                      <UrgencyBadge urgency={r.urgency} />
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{patientName(r)}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.labName}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {r.tests.length ? r.tests.map((t) => t.code).join(', ') : 'Scanned form'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{dayjs(r.createdAt).format('D MMM YYYY')}</Text>
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge status={r.status} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
      {data && data.total > LIMIT && (
        <Group justify="flex-end">
          <Pagination total={Math.ceil(data.total / LIMIT)} value={page} onChange={setPage} />
        </Group>
      )}
    </Stack>
  );
}
