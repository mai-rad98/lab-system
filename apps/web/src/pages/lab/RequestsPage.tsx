import {
  Alert,
  Badge,
  Group,
  Pagination,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconFileTypePdf, IconForms, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, type Paged } from '../../api/client';
import { patientName, type RequestRow } from '../../api/requests';
import { applyApiError } from '../../components/formError';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

const LIMIT = 25;

export function RequestsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('TO_CAPTURE');
  const [source, setSource] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status !== 'ALL') params.set('status', status);
  if (source) params.set('source', source);
  if (debounced) params.set('q', debounced);

  const { data, error, isLoading } = useQuery({
    queryKey: ['requests', status, source, debounced, page],
    queryFn: () =>
      api<Paged<RequestRow> & { counts: Record<string, number> }>(`/requests?${params}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Stack>
      <div>
        <Title order={2}>Requests</Title>
        <Text c="dimmed" size="sm">
          Work queues: capture new requests, collect samples, then check them in at reception.
        </Text>
      </div>
      <Group justify="space-between">
        <Group>
          <SegmentedControl
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            data={[
              { value: 'TO_CAPTURE', label: `To capture (${data?.counts.TO_CAPTURE ?? 0})` },
              { value: 'TO_COLLECT', label: `To collect (${data?.counts.TO_COLLECT ?? 0})` },
              { value: 'TO_RECEIVE', label: `At reception (${data?.counts.TO_RECEIVE ?? 0})` },
              { value: 'ALL', label: 'All' },
            ]}
          />
          <Select
            placeholder="Any source"
            data={[
              { value: 'electronic', label: 'Electronic form' },
              { value: 'scanned', label: 'Scanned form' },
            ]}
            value={source}
            onChange={(v) => {
              setSource(v);
              setPage(1);
            }}
            clearable
            w={180}
          />
        </Group>
        <TextInput
          placeholder="Request no., patient or Omang"
          leftSection={<IconSearch size={16} />}
          value={q}
          onChange={(e) => {
            setQ(e.currentTarget.value);
            setPage(1);
          }}
          w={280}
        />
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={820}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Request</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Tests</Table.Th>
                <Table.Th>Received</Table.Th>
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
                    <Text c="dimmed">
                      {status === 'TO_CAPTURE'
                        ? 'No new requests. You will be notified when one arrives.'
                        : status === 'ALL'
                          ? 'No requests found.'
                          : 'Nothing waiting here.'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((r) => (
                <Table.Tr
                  key={r._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/lab/requests/${r._id}`)}
                >
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      {r.source === 'scanned' ? (
                        <IconFileTypePdf size={16} color="var(--mantine-color-orange-6)" />
                      ) : (
                        <IconForms size={16} color="var(--mantine-color-blue-6)" />
                      )}
                      <Text fw={500} size="sm">
                        {r.requestNo}
                      </Text>
                      <UrgencyBadge urgency={r.urgency} />
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c={r.patient?.lastName ? undefined : 'dimmed'}>
                      {patientName(r)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.doctor?.name}</Text>
                    <Text size="xs" c="dimmed">
                      {r.doctor?.practiceName}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {r.tests.length ? (
                      <Text size="sm">{r.tests.map((t) => t.code).join(', ')}</Text>
                    ) : (
                      <Badge variant="outline" color="orange" size="sm">
                        On scanned form
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{dayjs(r.createdAt).format('D MMM HH:mm')}</Text>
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
