import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconGripVertical, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { zodResolver } from '@hookform/resolvers/zod';
import { departmentSchema, type DepartmentInput } from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../api/client';
import { useDepartments, useTests, type Department } from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';

type FormIn = z.input<typeof departmentSchema>;

function DepartmentForm({ dept, onDone }: { dept: Department | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, DepartmentInput>({
    resolver: zodResolver(departmentSchema),
    defaultValues: dept
      ? {
          name: dept.name,
          code: dept.code,
          description: dept.description ?? '',
          active: dept.active,
        }
      : { active: true },
  });
  const save = useMutation({
    mutationFn: (input: DepartmentInput) =>
      dept
        ? api(`/departments/${dept._id}`, { method: 'PATCH', json: input })
        : api('/departments', { method: 'POST', json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['departments'] });
      notifications.show({
        color: 'teal',
        message: dept ? 'Department updated' : 'Department added',
      });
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
        <TextInput
          label="Name"
          placeholder="e.g. Haematology"
          withAsterisk
          {...register('name')}
          error={formState.errors.name?.message}
        />
        <TextInput
          label="Code"
          placeholder="e.g. HAEM"
          withAsterisk
          {...register('code')}
          error={formState.errors.code?.message}
        />
        <Textarea label="Description" autosize minRows={2} {...register('description')} />
        <Controller
          control={control}
          name="active"
          render={({ field }) => (
            <Switch
              label="Active"
              description="Inactive departments can't receive new tests or rotations"
              checked={!!field.value}
              onChange={(e) => field.onChange(e.currentTarget.checked)}
              color="teal"
            />
          )}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" color="teal" loading={save.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function SortableRow({
  dept,
  position,
  testCount,
  onEdit,
  onDelete,
}: {
  dept: Department;
  position: number;
  testCount: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dept._id,
  });
  return (
    <Paper
      ref={setNodeRef}
      withBorder
      p="sm"
      radius="md"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        zIndex: isDragging ? 1 : undefined,
        position: 'relative',
      }}
    >
      <Group justify="space-between" wrap="nowrap">
        <Group wrap="nowrap">
          <ActionIcon
            variant="subtle"
            color="gray"
            style={{ cursor: 'grab' }}
            aria-label={`Drag to reorder ${dept.name}`}
            {...attributes}
            {...listeners}
          >
            <IconGripVertical size={18} />
          </ActionIcon>
          <Badge variant="filled" color="teal" circle>
            {position}
          </Badge>
          <div>
            <Group gap="xs">
              <Text fw={500}>{dept.name}</Text>
              <Badge variant="outline" color="gray" size="sm">
                {dept.code}
              </Badge>
              {!dept.active && (
                <Badge color="gray" variant="light" size="sm">
                  Inactive
                </Badge>
              )}
            </Group>
            <Text size="xs" c="dimmed">
              {testCount} test{testCount === 1 ? '' : 's'}
              {dept.description ? ` · ${dept.description}` : ''}
            </Text>
          </div>
        </Group>
        <Group gap={4} wrap="nowrap">
          <Tooltip label="Edit">
            <ActionIcon variant="subtle" onClick={onEdit} aria-label="Edit">
              <IconPencil size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Delete">
            <ActionIcon variant="subtle" color="red" onClick={onDelete} aria-label="Delete">
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
    </Paper>
  );
}

export function DepartmentsTab() {
  const qc = useQueryClient();
  const { data: departments, error } = useDepartments();
  const { data: tests } = useTests();
  const [editing, setEditing] = useState<Department | null>(null);
  const [opened, { open, close }] = useDisclosure();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ items: Department[] }>('/departments/order', { method: 'PUT', json: { ids } }),
    onMutate: (ids) => {
      const prev = qc.getQueryData<Department[]>(['departments']);
      qc.setQueryData(
        ['departments'],
        ids.map((id) => prev!.find((d) => d._id === id)!),
      );
      return { prev };
    },
    onError: (err, _ids, ctx) => {
      qc.setQueryData(['departments'], ctx?.prev);
      notifications.show({ color: 'red', message: applyApiError(err) });
    },
    onSuccess: (res) => qc.setQueryData(['departments'], res.items),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/departments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['departments'] });
      notifications.show({ color: 'teal', message: 'Department deleted' });
    },
    onError: (err) =>
      notifications.show({ color: 'red', title: 'Could not delete', message: applyApiError(err) }),
  });

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!departments || !over || active.id === over.id) return;
    const from = departments.findIndex((d) => d._id === active.id);
    const to = departments.findIndex((d) => d._id === over.id);
    reorder.mutate(arrayMove(departments, from, to).map((d) => d._id));
  }

  const testCount = (id: string) => (tests ?? []).filter((t) => t.departmentId === id).length;

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Text size="sm" c="dimmed" maw={560}>
          Drag departments into your processing order. When a sample needs several departments, it
          goes to the one at the top first, then the next.
        </Text>
        <Button
          leftSection={<IconPlus size={16} />}
          color="teal"
          onClick={() => {
            setEditing(null);
            open();
          }}
        >
          Add department
        </Button>
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      {departments?.length === 0 && (
        <Paper withBorder p="xl" radius="md">
          <Text c="dimmed" ta="center">
            No departments yet. Add Haematology, Chemistry, Microbiology…
          </Text>
        </Paper>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext
          items={(departments ?? []).map((d) => d._id)}
          strategy={verticalListSortingStrategy}
        >
          <Stack gap="xs">
            {departments?.map((d, i) => (
              <SortableRow
                key={d._id}
                dept={d}
                position={i + 1}
                testCount={testCount(d._id)}
                onEdit={() => {
                  setEditing(d);
                  open();
                }}
                onDelete={() => {
                  if (window.confirm(`Delete ${d.name}?`)) remove.mutate(d._id);
                }}
              />
            ))}
          </Stack>
        </SortableContext>
      </DndContext>
      <Modal
        opened={opened}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Add department'}
      >
        <DepartmentForm key={editing?._id ?? 'new'} dept={editing} onDone={close} />
      </Modal>
    </Stack>
  );
}
