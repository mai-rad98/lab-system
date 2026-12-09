import {
  Alert,
  Badge,
  Code,
  Group,
  Pagination,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { api, type Paged } from '../../api/client';
import { applyApiError } from '../../components/formError';

interface AuditRow {
  _id: string;
  action: string;
  entity: string;
  entityId?: string;
  createdAt: string;
  ip?: string;
  userId?: { name: string; email: string; role: string } | null;
}

const LIMIT = 25;

export function AuditLogPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ['audit', page],
    queryFn: () => api<Paged<AuditRow>>(`/audit?page=${page}&limit=${LIMIT}`),
    placeholderData: (prev) => prev,
  });

  return (
    <Stack>
      <div>
        <Title order={2}>Audit log</Title>
        <Text c="dimmed" size="sm">
          Every sign-in and change to records in your lab
        </Text>
      </div>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={640}>
          <Table striped verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>When</Table.Th>
                <Table.Th>Who</Table.Th>
                <Table.Th>Action</Table.Th>
                <Table.Th>Record</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={4}>
                    <Text c="dimmed">Loading…</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((row) => (
                <Table.Tr key={row._id}>
                  <Table.Td>
                    <Text size="sm">{dayjs(row.createdAt).format('DD MMM YYYY HH:mm')}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{row.userId?.name ?? 'System'}</Text>
                    {row.userId && (
                      <Text size="xs" c="dimmed">
                        {row.userId.email}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      variant="light"
                      color={
                        row.action.includes('failed') || row.action.includes('reuse')
                          ? 'red'
                          : 'teal'
                      }
                    >
                      {row.action}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {row.entity} {row.entityId && <Code>{row.entityId.slice(-6)}</Code>}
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
          <Pagination
            total={Math.ceil(data.total / LIMIT)}
            value={page}
            onChange={setPage}
            color="teal"
          />
        </Group>
      )}
    </Stack>
  );
}
