import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { byId, useDepartments, useTests, type LabTest } from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';
import { TestForm } from './TestForm';

export function TestsTab() {
  const { data: tests, error, isLoading } = useTests();
  const { data: departments } = useDepartments();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState<string | null>(null);
  const [editing, setEditing] = useState<LabTest | null>(null);
  const [opened, { open, close }] = useDisclosure();
  const depts = byId(departments);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (tests ?? []).filter(
      (t) =>
        (!dept || t.departmentId === dept) &&
        (!needle ||
          t.name.toLowerCase().includes(needle) ||
          t.code.toLowerCase().includes(needle) ||
          t.tariffCodes.some((c) => c.toLowerCase().includes(needle))),
    );
  }, [tests, q, dept]);

  return (
    <>
      <Group justify="space-between" mb="md">
        <Group>
          <TextInput
            placeholder="Search name, code or tariff"
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
            w={260}
          />
          <Select
            placeholder="All departments"
            data={(departments ?? []).map((d) => ({ value: d._id, label: d.name }))}
            value={dept}
            onChange={setDept}
            clearable
            w={200}
          />
        </Group>
        <Button
          leftSection={<IconPlus size={16} />}
          color="teal"
          onClick={() => {
            setEditing(null);
            open();
          }}
          disabled={!departments?.length}
        >
          Add test
        </Button>
      </Group>
      {!departments?.length && !isLoading && (
        <Alert color="yellow" mb="md">
          Add departments first; every test belongs to a department.
        </Alert>
      )}
      {error && <Alert color="red">{applyApiError(error)}</Alert>}

      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={760}>
          <Table striped highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Test</Table.Th>
                <Table.Th>Department</Table.Th>
                <Table.Th>Sample</Table.Th>
                <Table.Th>Tariffs</Table.Th>
                <Table.Th>Fields</Table.Th>
                <Table.Th>TAT</Table.Th>
                <Table.Th ta="right">Cash price</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed">Loading…</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {!isLoading && rows.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed">
                      {tests?.length ? 'No tests match your search.' : 'No tests yet.'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows.map((t) => (
                <Table.Tr
                  key={t._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setEditing(t);
                    open();
                  }}
                >
                  <Table.Td>
                    <Group gap="xs">
                      <Text fw={500}>{t.name}</Text>
                      <Badge variant="outline" color="gray" size="sm">
                        {t.code}
                      </Badge>
                      {!t.active && (
                        <Badge color="gray" variant="light" size="sm">
                          Inactive
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>{depts.get(t.departmentId)?.name ?? '—'}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{t.sampleType}</Text>
                    {t.container && (
                      <Text size="xs" c="dimmed">
                        {t.container}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {t.tariffCodes.map((c) => (
                        <Badge key={c} variant="light" size="sm">
                          {c}
                        </Badge>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td>{t.resultFields.length}</Table.Td>
                  <Table.Td>{t.turnaroundHours}h</Table.Td>
                  <Table.Td ta="right">BWP {t.cashPrice.toFixed(2)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>

      <Modal
        opened={opened}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Add test'}
        size="70rem"
      >
        <TestForm key={editing?._id ?? 'new'} test={editing} onDone={close} />
      </Modal>
    </>
  );
}
