import {
  Alert,
  Badge,
  Group,
  Pagination,
  Paper,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconBarcode } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, type Paged } from '../../api/client';
import { fullName, type SampleRow } from '../../api/requests';
import { applyApiError } from '../../components/formError';
import { SampleStatusBadge } from '../../components/intake/SampleStatusBadge';
import { UrgencyBadge } from '../../components/StatusBadge';

const LIMIT = 30;

/** Reception desk: scan a label to open its request, or work through samples awaiting reception. */
export function SamplesPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('collected');
  const [page, setPage] = useState(1);
  const [code, setCode] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (status !== 'all') params.set('status', status);
  const { data, error, isLoading } = useQuery({
    queryKey: ['samples', status, page],
    queryFn: () => api<Paged<SampleRow>>(`/samples?${params}`),
    placeholderData: keepPreviousData,
  });

  const lookup = async () => {
    const value = code.trim();
    if (!value) return;
    setScanError(null);
    try {
      const { sample } = await api<{ sample: SampleRow }>(
        `/samples/code/${encodeURIComponent(value)}`,
      );
      navigate(`/lab/requests/${sample.requestId}`);
    } catch (err) {
      setScanError(
        err instanceof ApiError && err.status === 404
          ? `No sample with ID ${value}`
          : applyApiError(err),
      );
      setCode('');
    }
  };

  return (
    <Stack>
      <div>
        <Title order={2}>Samples</Title>
        <Text c="dimmed" size="sm">
          Scan a sample label to open its request for reception.
        </Text>
      </div>
      <TextInput
        size="lg"
        placeholder="Scan or type a sample ID, e.g. DEMO-261209-0001"
        leftSection={<IconBarcode />}
        value={code}
        onChange={(e) => setCode(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void lookup();
        }}
        error={scanError}
        maw={520}
        autoFocus
      />
      <SegmentedControl
        w="fit-content"
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        data={[
          { value: 'collected', label: 'Awaiting reception' },
          { value: 'accepted', label: 'Accepted' },
          { value: 'rejected', label: 'Rejected' },
          { value: 'all', label: 'All' },
        ]}
      />
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={760}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Sample ID</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Sample</Table.Th>
                <Table.Th>Tests</Table.Th>
                <Table.Th>Collected</Table.Th>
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
                    <Text c="dimmed">No samples here.</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((s) => (
                <Table.Tr
                  key={s._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/lab/requests/${s.requestId}`)}
                >
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Text ff="monospace" fw={600} size="sm">
                        {s.sampleId}
                      </Text>
                      {s.request && <UrgencyBadge urgency={s.request.urgency} />}
                    </Group>
                    <Text size="xs" c="dimmed">
                      {s.request?.requestNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{fullName(s.request?.patient)}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{s.name}</Text>
                    <Text size="xs" c="dimmed">
                      {s.volume} {s.volumeUnit}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {s.tests.map((t) => (
                        <Badge key={t.testId} size="xs" variant="light">
                          {t.code}
                        </Badge>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{dayjs(s.collectedAt).format('D MMM HH:mm')}</Text>
                  </Table.Td>
                  <Table.Td>
                    <SampleStatusBadge status={s.status} />
                    {s.reception?.reason && (
                      <Text size="xs" c="dimmed" lineClamp={1}>
                        {s.reception.reason}
                      </Text>
                    )}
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
