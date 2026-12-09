import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  MultiSelect,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  addDays,
  assignmentSchema,
  CYCLE_LABELS,
  periodBounds,
  ROTATION_CYCLES,
  rotationDepartmentOn,
  rotationSchema,
  todayInBotswana,
  type AssignmentInput,
  type RotationInput,
} from '@lab/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../api/client';
import {
  byId,
  useAssignments,
  useDepartments,
  useRotations,
  useStaff,
  type Assignment,
  type Department,
  type Rotation,
} from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';

const COLORS = [
  'teal',
  'indigo',
  'grape',
  'orange',
  'cyan',
  'pink',
  'lime',
  'violet',
  'yellow',
  'red',
];
const deptColor = (depts: Department[], id: string) =>
  COLORS[
    Math.max(
      0,
      depts.findIndex((d) => d._id === id),
    ) % COLORS.length
  ];
const fmt = (d: string) => dayjs(d).format('D MMM YYYY');

interface DutyEntry {
  scientistId: string;
  departmentId: string;
  startDate: string;
  endDate: string;
  source: 'rotation' | 'manual';
}

/** Monday of the week containing `date`. */
function mondayOf(date: string) {
  const dow = (dayjs(date).day() + 6) % 7;
  return addDays(date, -dow);
}

const WEEKS = 8;

function RosterGrid() {
  const [start, setStart] = useState(() => mondayOf(todayInBotswana()));
  const end = addDays(start, WEEKS * 7 - 1);
  const { data: departments = [] } = useDepartments();
  const { data: staff = [] } = useStaff();
  const { data, isLoading } = useQuery({
    queryKey: ['roster', start],
    queryFn: () =>
      api<{ entries: DutyEntry[] }>(`/roster?from=${start}&to=${end}`).then((r) => r.entries),
  });
  const depts = byId(departments);
  const scientists = staff.filter((s) => s.role === 'SCIENTIST' && s.status !== 'disabled');
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(start, i * 7));
  const today = todayInBotswana();

  const cell = (scientistId: string, weekStart: string) => {
    const weekEnd = addDays(weekStart, 6);
    const hits = (data ?? []).filter(
      (e) => e.scientistId === scientistId && e.startDate <= weekEnd && e.endDate >= weekStart,
    );
    const seen = new Map<string, boolean>();
    for (const h of hits)
      seen.set(h.departmentId, (seen.get(h.departmentId) ?? false) || h.source === 'manual');
    return [...seen].map(([id, manual]) => (
      <Tooltip
        key={id}
        label={`${depts.get(id)?.name ?? 'Unknown'}${manual ? ' (manual assignment)' : ''}`}
      >
        <Badge size="sm" color={deptColor(departments, id)} variant={manual ? 'outline' : 'light'}>
          {depts.get(id)?.code ?? '?'}
        </Badge>
      </Tooltip>
    ));
  };

  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="sm">
        <div>
          <Title order={4}>Roster</Title>
          <Text size="sm" c="dimmed">
            Calculated from your rotations. Outlined badges are manual assignments, which override
            the rotation.
          </Text>
        </div>
        <Group gap={4}>
          <ActionIcon
            variant="default"
            onClick={() => setStart(addDays(start, -7 * 4))}
            aria-label="Earlier"
          >
            <IconChevronLeft size={16} />
          </ActionIcon>
          <Button variant="default" size="xs" onClick={() => setStart(mondayOf(today))}>
            This week
          </Button>
          <ActionIcon
            variant="default"
            onClick={() => setStart(addDays(start, 7 * 4))}
            aria-label="Later"
          >
            <IconChevronRight size={16} />
          </ActionIcon>
        </Group>
      </Group>
      <Table.ScrollContainer minWidth={800}>
        <Table withColumnBorders verticalSpacing={6} style={{ opacity: isLoading ? 0.5 : 1 }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Scientist</Table.Th>
              {weeks.map((w) => (
                <Table.Th key={w} bg={w <= today && today <= addDays(w, 6) ? 'teal.0' : undefined}>
                  <Text size="xs" fw={600}>
                    {dayjs(w).format('D MMM')}
                  </Text>
                  <Text size="xs" c="dimmed">
                    week
                  </Text>
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {scientists.map((s) => (
              <Table.Tr key={s._id}>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {s.name}
                  </Text>
                </Table.Td>
                {weeks.map((w) => (
                  <Table.Td
                    key={w}
                    bg={w <= today && today <= addDays(w, 6) ? 'teal.0' : undefined}
                  >
                    <Group gap={4}>{cell(s._id, w)}</Group>
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
            {scientists.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={WEEKS + 1}>
                  <Text c="dimmed" size="sm">
                    No scientists yet. Invite them on the Staff tab.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}

type RotationFormIn = z.input<typeof rotationSchema>;

function RotationPreview({
  control,
}: {
  control: import('react-hook-form').Control<RotationFormIn>;
}) {
  const v = useWatch({ control });
  const { data: staff = [] } = useStaff();
  const { data: departments = [] } = useDepartments();
  const people = byId(staff);
  const depts = byId(departments);
  if (
    !v.cycle ||
    !v.startDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v.startDate) ||
    !v.scientistIds?.length ||
    !v.departmentIds?.length
  )
    return null;
  const rule = {
    cycle: v.cycle,
    startDate: v.startDate,
    scientistIds: v.scientistIds as string[],
    departmentIds: v.departmentIds as string[],
  };
  const periods = Array.from(
    { length: Math.min(4, Math.max(rule.departmentIds.length, 2)) },
    (_, i) => periodBounds(rule.cycle, rule.startDate, i),
  );
  return (
    <Paper withBorder p="sm" radius="md" bg="gray.0">
      <Text size="sm" fw={500} mb={4}>
        Preview
      </Text>
      <Table withColumnBorders verticalSpacing={4} fz="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Scientist</Table.Th>
            {periods.map((p) => (
              <Table.Th key={p.index}>
                {dayjs(p.startDate).format('D MMM')} – {dayjs(p.endDate).format('D MMM')}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rule.scientistIds.map((sid) => (
            <Table.Tr key={sid}>
              <Table.Td>{people.get(sid)?.name}</Table.Td>
              {periods.map((p) => {
                const d = rotationDepartmentOn(rule, sid, p.startDate);
                return (
                  <Table.Td key={p.index}>
                    <Badge size="xs" color={deptColor(departments, d ?? '')} variant="light">
                      {d ? depts.get(d)?.code : '—'}
                    </Badge>
                  </Table.Td>
                );
              })}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

function RotationForm({ rotation, onDone }: { rotation: Rotation | null; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: staff = [] } = useStaff();
  const { data: departments = [] } = useDepartments();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<RotationFormIn, unknown, RotationInput>({
    resolver: zodResolver(rotationSchema),
    defaultValues: rotation
      ? {
          name: rotation.name,
          cycle: rotation.cycle,
          startDate: rotation.startDate,
          scientistIds: rotation.scientistIds,
          departmentIds: rotation.departmentIds,
          active: rotation.active,
        }
      : {
          name: '',
          cycle: 'monthly',
          startDate: mondayOf(todayInBotswana()),
          scientistIds: [],
          departmentIds: departments.filter((d) => d.active).map((d) => d._id),
          active: true,
        },
  });
  const e = formState.errors;
  const save = useMutation({
    mutationFn: (input: RotationInput) =>
      rotation
        ? api(`/rotations/${rotation._id}`, { method: 'PUT', json: input })
        : api('/rotations', { method: 'POST', json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rotations'] });
      void qc.invalidateQueries({ queryKey: ['roster'] });
      notifications.show({ color: 'teal', message: 'Rotation saved' });
      onDone();
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setError(null);
        save.mutate(v);
      })}
      noValidate
    >
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <TextInput
            label="Name"
            placeholder="e.g. Bench rotation"
            withAsterisk
            {...register('name')}
            error={e.name?.message}
          />
          <Controller
            control={control}
            name="cycle"
            render={({ field }) => (
              <Select
                label="Rotate"
                data={ROTATION_CYCLES.map((c) => ({ value: c, label: CYCLE_LABELS[c] }))}
                value={field.value}
                onChange={(v) => v && field.onChange(v)}
                allowDeselect={false}
              />
            )}
          />
          <TextInput
            type="date"
            label="First period starts"
            withAsterisk
            {...register('startDate')}
            error={e.startDate?.message}
          />
        </SimpleGrid>
        <Controller
          control={control}
          name="scientistIds"
          render={({ field }) => (
            <MultiSelect
              label="Scientists"
              description="Order matters: the first scientist starts in the first department"
              withAsterisk
              searchable
              data={staff
                .filter((s) => s.role === 'SCIENTIST' && s.status !== 'disabled')
                .map((s) => ({ value: s._id, label: s.name }))}
              value={field.value ?? []}
              onChange={field.onChange}
              error={e.scientistIds?.message ?? e.scientistIds?.root?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="departmentIds"
          render={({ field }) => (
            <MultiSelect
              label="Departments, in rotation order"
              description="Each period, everyone moves on to the next department in this list"
              withAsterisk
              data={departments
                .filter((d) => d.active)
                .map((d) => ({ value: d._id, label: d.name }))}
              value={field.value ?? []}
              onChange={field.onChange}
              error={e.departmentIds?.message ?? e.departmentIds?.root?.message}
            />
          )}
        />
        <RotationPreview control={control} />
        <Group justify="space-between">
          <Controller
            control={control}
            name="active"
            render={({ field }) => (
              <Switch
                label="Active"
                checked={!!field.value}
                onChange={(ev) => field.onChange(ev.currentTarget.checked)}
                color="teal"
              />
            )}
          />
          <Group>
            <Button variant="default" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" color="teal" loading={save.isPending}>
              Save rotation
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}

type AssignmentFormIn = z.input<typeof assignmentSchema>;

function AssignmentForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { data: staff = [] } = useStaff();
  const { data: departments = [] } = useDepartments();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<AssignmentFormIn, unknown, AssignmentInput>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: {
      userId: '',
      departmentId: '',
      startDate: todayInBotswana(),
      endDate: '',
      note: '',
    },
  });
  const e = formState.errors;
  const save = useMutation({
    mutationFn: (input: AssignmentInput) => api('/assignments', { method: 'POST', json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['assignments'] });
      void qc.invalidateQueries({ queryKey: ['roster'] });
      notifications.show({ color: 'teal', message: 'Assignment added' });
      onDone();
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });
  return (
    <form
      onSubmit={handleSubmit((v) => {
        setError(null);
        save.mutate(v);
      })}
      noValidate
    >
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Controller
          control={control}
          name="userId"
          render={({ field }) => (
            <Select
              label="Scientist"
              withAsterisk
              searchable
              data={staff
                .filter((s) => s.role === 'SCIENTIST' && s.status !== 'disabled')
                .map((s) => ({ value: s._id, label: s.name }))}
              value={field.value || null}
              onChange={(v) => field.onChange(v ?? '')}
              error={e.userId?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="departmentId"
          render={({ field }) => (
            <Select
              label="Department"
              withAsterisk
              data={departments
                .filter((d) => d.active)
                .map((d) => ({ value: d._id, label: d.name }))}
              value={field.value || null}
              onChange={(v) => field.onChange(v ?? '')}
              error={e.departmentId?.message}
            />
          )}
        />
        <SimpleGrid cols={2}>
          <TextInput
            type="date"
            label="From"
            withAsterisk
            {...register('startDate')}
            error={e.startDate?.message}
          />
          <TextInput
            type="date"
            label="To"
            description="Leave empty for a permanent assignment"
            {...register('endDate')}
            error={e.endDate?.message}
          />
        </SimpleGrid>
        <TextInput label="Note" placeholder="e.g. Covering leave" {...register('note')} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" color="teal" loading={save.isPending}>
            Add assignment
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function RotationsTab() {
  const qc = useQueryClient();
  const { data: rotations = [], error } = useRotations();
  const { data: assignments = [] } = useAssignments();
  const { data: staff = [] } = useStaff();
  const { data: departments = [] } = useDepartments();
  const people = byId(staff);
  const depts = byId(departments);
  const [editing, setEditing] = useState<Rotation | null>(null);
  const [rotOpen, rot] = useDisclosure();
  const [asgOpen, asg] = useDisclosure();
  const today = todayInBotswana();

  const invalidate = () =>
    ['rotations', 'assignments', 'roster'].forEach(
      (k) => void qc.invalidateQueries({ queryKey: [k] }),
    );
  const delRotation = useMutation({
    mutationFn: (id: string) => api(`/rotations/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
  const delAssignment = useMutation({
    mutationFn: (id: string) => api(`/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  const currentAssignments = useMemo(
    () => assignments.filter((a: Assignment) => !a.endDate || a.endDate >= today),
    [assignments, today],
  );

  return (
    <Stack>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <RosterGrid />

      <Paper withBorder p="md" radius="md">
        <Group justify="space-between" mb="sm">
          <div>
            <Title order={4}>Rotations</Title>
            <Text size="sm" c="dimmed">
              Scientists move through departments on a fixed cycle. A scientist can be on one active
              rotation.
            </Text>
          </div>
          <Button
            leftSection={<IconPlus size={16} />}
            color="teal"
            onClick={() => {
              setEditing(null);
              rot.open();
            }}
            disabled={!departments.length}
          >
            New rotation
          </Button>
        </Group>
        <Stack gap="xs">
          {rotations.map((r) => {
            return (
              <Paper key={r._id} withBorder p="sm" radius="md" opacity={r.active ? 1 : 0.6}>
                <Group justify="space-between" wrap="nowrap">
                  <div>
                    <Group gap="xs">
                      <Text fw={500}>{r.name}</Text>
                      <Badge variant="light">{CYCLE_LABELS[r.cycle]}</Badge>
                      {!r.active && <Badge color="gray">Inactive</Badge>}
                    </Group>
                    <Text size="xs" c="dimmed">
                      Started {fmt(r.startDate)} · {r.scientistIds.length} scientists ·{' '}
                      {r.departmentIds.map((d) => depts.get(d)?.code ?? '?').join(' → ')}
                    </Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      onClick={() => {
                        setEditing(r);
                        rot.open();
                      }}
                      aria-label="Edit rotation"
                    >
                      <IconPencil size={16} />
                    </ActionIcon>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      onClick={() =>
                        window.confirm(`Delete rotation "${r.name}"?`) && delRotation.mutate(r._id)
                      }
                      aria-label="Delete rotation"
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                </Group>
              </Paper>
            );
          })}
          {rotations.length === 0 && (
            <Text size="sm" c="dimmed">
              No rotations. Small labs can skip rotations and use permanent assignments below.
            </Text>
          )}
        </Stack>
      </Paper>

      <Paper withBorder p="md" radius="md">
        <Group justify="space-between" mb="sm">
          <div>
            <Title order={4}>Manual assignments</Title>
            <Text size="sm" c="dimmed">
              Put a scientist in a department for a period (leave cover) or permanently. These
              override rotations.
            </Text>
          </div>
          <Button
            leftSection={<IconPlus size={16} />}
            variant="light"
            onClick={asg.open}
            disabled={!departments.length}
          >
            Add assignment
          </Button>
        </Group>
        <Table verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Scientist</Table.Th>
              <Table.Th>Department</Table.Th>
              <Table.Th>Dates</Table.Th>
              <Table.Th>Note</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {currentAssignments.map((a) => (
              <Table.Tr key={a._id}>
                <Table.Td>{people.get(a.userId)?.name ?? '—'}</Table.Td>
                <Table.Td>
                  <Badge color={deptColor(departments, a.departmentId)} variant="outline">
                    {depts.get(a.departmentId)?.name ?? '?'}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">
                    {fmt(a.startDate)} – {a.endDate ? fmt(a.endDate) : 'permanent'}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" c="dimmed">
                    {a.note ?? ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    onClick={() => delAssignment.mutate(a._id)}
                    aria-label="Remove assignment"
                  >
                    <IconTrash size={14} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
            {currentAssignments.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text size="sm" c="dimmed">
                    No current manual assignments.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Paper>

      <Modal
        opened={rotOpen}
        onClose={rot.close}
        title={editing ? `Edit ${editing.name}` : 'New rotation'}
        size="xl"
      >
        <RotationForm key={editing?._id ?? 'new'} rotation={editing} onDone={rot.close} />
      </Modal>
      <Modal opened={asgOpen} onClose={asg.close} title="Add assignment">
        {asgOpen && <AssignmentForm onDone={asg.close} />}
      </Modal>
    </Stack>
  );
}
