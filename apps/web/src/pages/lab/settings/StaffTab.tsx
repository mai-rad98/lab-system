import {
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  ActionIcon,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconDots,
  IconMail,
  IconPencil,
  IconPlus,
  IconUserCheck,
  IconUserOff,
} from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { inviteStaffSchema, type InviteStaffInput } from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../api/client';
import { useStaff, type StaffMember } from '../../../api/hooks';
import { useAuth } from '../../../app/auth';
import { applyApiError } from '../../../components/formError';

type FormIn = z.input<typeof inviteStaffSchema>;

const STATUS_COLOR = { active: 'teal', invited: 'yellow', disabled: 'gray' } as const;

function StaffForm({ member, onDone }: { member: StaffMember | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, InviteStaffInput>({
    resolver: zodResolver(inviteStaffSchema),
    defaultValues: member
      ? {
          name: member.name,
          email: member.email,
          phone: member.phone ?? '',
          role: member.role,
          canVerify: member.canVerify,
        }
      : { name: '', email: '', phone: '', role: 'SCIENTIST', canVerify: false },
  });
  const role = useWatch({ control, name: 'role' });
  const save = useMutation({
    mutationFn: (input: InviteStaffInput) => {
      if (!member) return api('/staff', { method: 'POST', json: input });
      const { email: _email, ...rest } = input;
      return api(`/staff/${member._id}`, { method: 'PATCH', json: rest });
    },
    onSuccess: (_d, input) => {
      void qc.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        color: 'teal',
        message: member ? 'Staff member updated' : `Invite sent to ${input.email}`,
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
          label="Full name"
          withAsterisk
          {...register('name')}
          error={formState.errors.name?.message}
        />
        <TextInput
          label="Email"
          withAsterisk
          disabled={!!member}
          description={
            member ? "Email can't be changed" : 'They will receive an invite to set a password'
          }
          {...register('email')}
          error={formState.errors.email?.message}
        />
        <TextInput
          label="Phone"
          placeholder="71234567"
          {...register('phone')}
          error={formState.errors.phone?.message}
        />
        <Controller
          control={control}
          name="role"
          render={({ field }) => (
            <Stack gap={4}>
              <Text size="sm" fw={500}>
                Role
              </Text>
              <SegmentedControl
                data={[
                  { value: 'SCIENTIST', label: 'Scientist' },
                  { value: 'LAB_ADMIN', label: 'Lab admin' },
                ]}
                value={field.value}
                onChange={field.onChange}
              />
            </Stack>
          )}
        />
        {role === 'SCIENTIST' && (
          <Controller
            control={control}
            name="canVerify"
            render={({ field }) => (
              <Switch
                label="Can verify results"
                description="Authorised scientist or pathologist who signs off results"
                checked={!!field.value}
                onChange={(e) => field.onChange(e.currentTarget.checked)}
                color="teal"
              />
            )}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" color="teal" loading={save.isPending}>
            {member ? 'Save' : 'Send invite'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function StaffTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: staff, error } = useStaff();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [opened, { open, close }] = useDisclosure();

  const action = useMutation({
    mutationFn: ({ id, act }: { id: string; act: 'disable' | 'enable' | 'resend-invite' }) =>
      api<{ message?: string }>(`/staff/${id}/${act}`, { method: 'POST' }),
    onSuccess: (res, { act }) => {
      void qc.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        color: 'teal',
        message: res.message ?? (act === 'disable' ? 'Account disabled' : 'Account enabled'),
      });
    },
    onError: (err) => notifications.show({ color: 'red', message: applyApiError(err) }),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Lab admins manage settings and intake. Scientists process samples; verifiers also sign off
          results.
        </Text>
        <Button
          leftSection={<IconPlus size={16} />}
          color="teal"
          onClick={() => {
            setEditing(null);
            open();
          }}
        >
          Invite staff
        </Button>
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={700}>
          <Table striped verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Role</Table.Th>
                <Table.Th>Phone</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Last login</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {staff?.map((m) => (
                <Table.Tr key={m._id}>
                  <Table.Td>
                    <Text fw={500}>
                      {m.name}
                      {m._id === user?.id && (
                        <Text span c="dimmed" size="sm">
                          {' '}
                          (you)
                        </Text>
                      )}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {m.email}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      <Badge variant="light" color={m.role === 'LAB_ADMIN' ? 'indigo' : 'cyan'}>
                        {m.role === 'LAB_ADMIN' ? 'Lab admin' : 'Scientist'}
                      </Badge>
                      {m.canVerify && (
                        <Badge variant="outline" color="teal">
                          Verifier
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>{m.phone ?? '—'}</Table.Td>
                  <Table.Td>
                    <Badge color={STATUS_COLOR[m.status]} variant="dot">
                      {m.status}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {m.lastLoginAt ? dayjs(m.lastLoginAt).format('DD MMM YYYY HH:mm') : '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" aria-label="Actions">
                          <IconDots size={16} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          leftSection={<IconPencil size={14} />}
                          onClick={() => {
                            setEditing(m);
                            open();
                          }}
                        >
                          Edit
                        </Menu.Item>
                        {m.status === 'invited' && (
                          <Menu.Item
                            leftSection={<IconMail size={14} />}
                            onClick={() => action.mutate({ id: m._id, act: 'resend-invite' })}
                          >
                            Resend invite
                          </Menu.Item>
                        )}
                        {m.status !== 'disabled' && m._id !== user?.id && (
                          <Menu.Item
                            color="red"
                            leftSection={<IconUserOff size={14} />}
                            onClick={() =>
                              window.confirm(
                                `Disable ${m.name}? They will be signed out and unable to log in.`,
                              ) && action.mutate({ id: m._id, act: 'disable' })
                            }
                          >
                            Disable
                          </Menu.Item>
                        )}
                        {m.status === 'disabled' && (
                          <Menu.Item
                            leftSection={<IconUserCheck size={14} />}
                            onClick={() => action.mutate({ id: m._id, act: 'enable' })}
                          >
                            Enable
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
      <Modal
        opened={opened}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Invite staff'}
      >
        <StaffForm key={editing?._id ?? 'new'} member={editing} onDone={close} />
      </Modal>
    </Stack>
  );
}
