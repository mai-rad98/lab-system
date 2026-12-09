import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconDots,
  IconLink,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerDoctorSchema, type RegisterDoctorInput } from '@lab/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../api/client';
import { useMedicalAids } from '../../api/hooks';
import { applyApiError } from '../../components/formError';

interface LabDoctor {
  _id: string;
  name: string;
  email: string;
  phone: string;
  clinic: string;
  practiceName: string;
  hpcbNumber?: string;
  practiceNumbers: { medicalAidCode: string; number: string }[];
  linkStatus: 'active' | 'inactive';
  accountStatus: 'invited' | 'active' | 'disabled';
  otherLabs: number;
}

type FormIn = z.input<typeof registerDoctorSchema>;

const OUTCOME_MESSAGE = {
  invited: (d: LabDoctor) =>
    `${d.name} has been registered and invited by email to set a password.`,
  linked: (d: LabDoctor) =>
    `${d.name} already had an account (used by another lab). They are now linked to your lab and have been told by email.`,
  reactivated: (d: LabDoctor) => `${d.name} has been reactivated for your lab.`,
};

function DoctorForm({ doctor, onDone }: { doctor: LabDoctor | null; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: aids } = useMedicalAids();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, RegisterDoctorInput>({
    resolver: zodResolver(registerDoctorSchema),
    defaultValues: doctor
      ? {
          name: doctor.name,
          email: doctor.email,
          phone: doctor.phone,
          clinic: doctor.clinic,
          practiceName: doctor.practiceName,
          hpcbNumber: doctor.hpcbNumber ?? '',
          practiceNumbers: doctor.practiceNumbers,
        }
      : {
          name: '',
          email: '',
          phone: '',
          clinic: '',
          practiceName: '',
          hpcbNumber: '',
          practiceNumbers: [],
        },
  });
  const practice = useFieldArray({ control, name: 'practiceNumbers' });
  const e = formState.errors;

  const save = useMutation({
    mutationFn: (
      input: RegisterDoctorInput,
    ): Promise<{ doctor: LabDoctor; outcome?: keyof typeof OUTCOME_MESSAGE }> => {
      if (!doctor)
        return api<{ doctor: LabDoctor; outcome: keyof typeof OUTCOME_MESSAGE }>('/doctors', {
          method: 'POST',
          json: input,
        });
      const { email: _e, ...rest } = input;
      return api<{ doctor: LabDoctor; outcome?: undefined }>(`/doctors/${doctor._id}`, {
        method: 'PUT',
        json: rest,
      });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      notifications.show({
        color: 'teal',
        autoClose: 8000,
        message: res.outcome ? OUTCOME_MESSAGE[res.outcome](res.doctor) : 'Doctor updated',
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
        {!doctor && (
          <Text size="sm" c="dimmed">
            If this doctor already uses Lab System with another lab, enter the same email and they
            will be linked to your lab instead of getting a second account.
          </Text>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Full name"
            placeholder="Dr M. Smith"
            withAsterisk
            {...register('name')}
            error={e.name?.message}
          />
          <TextInput
            label="Email"
            withAsterisk
            disabled={!!doctor}
            description={doctor ? undefined : 'Used to log in'}
            {...register('email')}
            error={e.email?.message}
          />
          <TextInput
            label="Phone"
            placeholder="71234567"
            withAsterisk
            {...register('phone')}
            error={e.phone?.message}
          />
          <TextInput label="HPCB registration no." {...register('hpcbNumber')} />
          <TextInput
            label="Clinic"
            withAsterisk
            {...register('clinic')}
            error={e.clinic?.message}
          />
          <TextInput
            label="Practice name"
            withAsterisk
            {...register('practiceName')}
            error={e.practiceName?.message}
          />
        </SimpleGrid>
        <Stack gap={6}>
          <Text size="sm" fw={500}>
            Practice numbers per medical aid{' '}
            <Text span size="xs" c="dimmed">
              (printed on invoices)
            </Text>
          </Text>
          {practice.fields.map((f, i) => (
            <Group key={f.id} wrap="nowrap" align="flex-start">
              <Controller
                control={control}
                name={`practiceNumbers.${i}.medicalAidCode`}
                render={({ field }) => (
                  <Select
                    placeholder="Medical aid"
                    data={(aids ?? []).map((a) => a.code)}
                    value={field.value || null}
                    onChange={(v) => field.onChange(v ?? '')}
                    style={{ flex: 1 }}
                    error={e.practiceNumbers?.[i]?.medicalAidCode?.message}
                  />
                )}
              />
              <TextInput
                placeholder="Number"
                style={{ flex: 1 }}
                {...register(`practiceNumbers.${i}.number`)}
                error={e.practiceNumbers?.[i]?.number?.message}
              />
              <ActionIcon
                variant="subtle"
                color="red"
                mt={4}
                onClick={() => practice.remove(i)}
                aria-label="Remove"
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Group>
          ))}
          {(e.practiceNumbers?.message || e.practiceNumbers?.root?.message) && (
            <Text c="red" size="sm">
              {e.practiceNumbers?.message ?? e.practiceNumbers?.root?.message}
            </Text>
          )}
          <Group>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconPlus size={14} />}
              onClick={() => practice.append({ medicalAidCode: '', number: '' })}
            >
              Add practice number
            </Button>
          </Group>
        </Stack>
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" color="teal" loading={save.isPending}>
            {doctor ? 'Save' : 'Register doctor'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function DoctorsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [status, setStatus] = useState<string | null>('active');
  const [editing, setEditing] = useState<LabDoctor | null>(null);
  const [opened, { open, close }] = useDisclosure();
  const params = new URLSearchParams();
  if (debounced) params.set('q', debounced);
  if (status) params.set('status', status);
  const { data, error, isLoading } = useQuery({
    queryKey: ['doctors', debounced, status],
    queryFn: () => api<{ items: LabDoctor[] }>(`/doctors?${params}`).then((r) => r.items),
    placeholderData: keepPreviousData,
  });

  const action = useMutation({
    mutationFn: ({ id, act }: { id: string; act: 'deactivate' | 'reactivate' | 'resend-invite' }) =>
      api<{ message?: string }>(`/doctors/${id}/${act}`, { method: 'POST' }),
    onSuccess: (res, { act }) => {
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      notifications.show({
        color: 'teal',
        message:
          res.message ??
          (act === 'deactivate'
            ? 'Doctor deactivated: they can no longer send requests to your lab'
            : 'Doctor reactivated'),
      });
    },
    onError: (err) => notifications.show({ color: 'red', message: applyApiError(err) }),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <div>
          <Title order={2}>Doctors</Title>
          <Text c="dimmed" size="sm">
            Referring doctors who can send test requests to your lab
          </Text>
        </div>
        <Button
          leftSection={<IconPlus size={16} />}
          color="teal"
          onClick={() => {
            setEditing(null);
            open();
          }}
        >
          Register doctor
        </Button>
      </Group>
      <Group>
        <TextInput
          placeholder="Search name, practice, phone, email"
          leftSection={<IconSearch size={16} />}
          value={q}
          onChange={(e) => setQ(e.currentTarget.value)}
          w={320}
        />
        <Select
          data={[
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Deactivated' },
          ]}
          placeholder="All"
          value={status}
          onChange={setStatus}
          clearable
          w={160}
        />
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={760}>
          <Table striped verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Practice</Table.Th>
                <Table.Th>Phone</Table.Th>
                <Table.Th>Account</Table.Th>
                <Table.Th />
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
              {data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed">No doctors found.</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((d) => {
                const editable = d.accountStatus === 'invited' && d.otherLabs === 0;
                return (
                  <Table.Tr key={d._id} opacity={d.linkStatus === 'inactive' ? 0.6 : 1}>
                    <Table.Td>
                      <Group gap={6}>
                        <Text fw={500}>{d.name}</Text>
                        {d.otherLabs > 0 && (
                          <Tooltip
                            label={`Also refers to ${d.otherLabs} other lab(s) on Lab System`}
                          >
                            <IconLink size={14} color="var(--mantine-color-gray-6)" />
                          </Tooltip>
                        )}
                      </Group>
                      <Text size="xs" c="dimmed">
                        {d.email}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{d.practiceName}</Text>
                      <Text size="xs" c="dimmed">
                        {d.clinic}
                      </Text>
                    </Table.Td>
                    <Table.Td>{d.phone}</Table.Td>
                    <Table.Td>
                      <Group gap={4}>
                        <Badge
                          variant="dot"
                          color={
                            d.accountStatus === 'active'
                              ? 'teal'
                              : d.accountStatus === 'invited'
                                ? 'yellow'
                                : 'gray'
                          }
                        >
                          {d.accountStatus === 'invited' ? 'Invite pending' : d.accountStatus}
                        </Badge>
                        {d.linkStatus === 'inactive' && (
                          <Badge color="gray" variant="light">
                            Deactivated
                          </Badge>
                        )}
                      </Group>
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
                            disabled={!editable}
                            onClick={() => {
                              setEditing(d);
                              open();
                            }}
                          >
                            {editable ? 'Edit details' : 'Edit (doctor manages own profile)'}
                          </Menu.Item>
                          {d.accountStatus === 'invited' && (
                            <Menu.Item
                              leftSection={<IconMail size={14} />}
                              onClick={() => action.mutate({ id: d._id, act: 'resend-invite' })}
                            >
                              Resend invite
                            </Menu.Item>
                          )}
                          {d.linkStatus === 'active' ? (
                            <Menu.Item
                              color="red"
                              leftSection={<IconPlayerPause size={14} />}
                              onClick={() =>
                                window.confirm(`Stop accepting requests from ${d.name}?`) &&
                                action.mutate({ id: d._id, act: 'deactivate' })
                              }
                            >
                              Deactivate
                            </Menu.Item>
                          ) : (
                            <Menu.Item
                              leftSection={<IconPlayerPlay size={14} />}
                              onClick={() => action.mutate({ id: d._id, act: 'reactivate' })}
                            >
                              Reactivate
                            </Menu.Item>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
      <Modal
        opened={opened}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Register doctor'}
        size="lg"
      >
        <DoctorForm key={editing?._id ?? 'new'} doctor={editing} onDone={close} />
      </Modal>
    </Stack>
  );
}
