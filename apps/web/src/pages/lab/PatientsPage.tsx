import {
  Alert,
  Group,
  Pagination,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, type Paged } from '../../api/client';
import { fullName, type PatientRecord } from '../../api/requests';
import { applyApiError } from '../../components/formError';
import { age } from '../../components/RequestSummary';

const LIMIT = 25;

export function PatientsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (debounced) params.set('q', debounced);
  const { data, error, isLoading } = useQuery({
    queryKey: ['patients', debounced, page],
    queryFn: () => api<Paged<PatientRecord>>(`/patients?${params}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Stack>
      <div>
        <Title order={2}>Patients</Title>
        <Text c="dimmed" size="sm">
          Patient records are created or linked when a request is captured.
        </Text>
      </div>
      <TextInput
        placeholder="Name, Omang, phone or patient number"
        leftSection={<IconSearch size={16} />}
        value={q}
        onChange={(e) => {
          setQ(e.currentTarget.value);
          setPage(1);
        }}
        maw={360}
      />
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={720}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Born</Table.Th>
                <Table.Th>Omang / passport</Table.Th>
                <Table.Th>Phone</Table.Th>
                <Table.Th>Medical aid</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed">Loading…</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed">{debounced ? 'No patients match.' : 'No patients yet.'}</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((p) => (
                <Table.Tr
                  key={p._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/lab/patients/${p._id}`)}
                >
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {fullName(p)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {p.patientNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {dayjs(p.dateOfBirth).format('D MMM YYYY')} ({age(p.dateOfBirth)}, {p.sex})
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{p.omang ?? p.passportNo ?? '—'}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{p.phone}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {p.medicalAid?.medicalAidCode
                        ? `${p.medicalAid.medicalAidCode} ${p.medicalAid.memberNo ?? ''}`
                        : 'Cash'}
                    </Text>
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
