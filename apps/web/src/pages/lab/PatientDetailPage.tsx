import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconPencil } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { updatePatientSchema, type RequestStatus, type UpdatePatientInput } from '@lab/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import type { z } from 'zod';
import { api } from '../../api/client';
import { fullName, type PatientRecord } from '../../api/requests';
import { applyApiError } from '../../components/formError';
import { age } from '../../components/RequestSummary';
import { StatusBadge } from '../../components/StatusBadge';

interface PatientDetail {
  patient: PatientRecord;
  requests: {
    _id: string;
    requestNo: string;
    requestDate: string;
    status: RequestStatus;
    urgency: 'routine' | 'urgent';
    tests: { testId: string; code: string; name: string }[];
    doctorName?: string;
    billing?: { type?: string; medicalAidCode?: string };
  }[];
}

type FormIn = z.input<typeof updatePatientSchema>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
        {label}
      </Text>
      <Text size="sm">{children || '—'}</Text>
    </div>
  );
}

function EditPatient({ patient, onClose }: { patient: PatientRecord; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, UpdatePatientInput>({
    resolver: zodResolver(updatePatientSchema),
    defaultValues: {
      firstName: patient.firstName,
      lastName: patient.lastName,
      dateOfBirth: patient.dateOfBirth,
      sex: patient.sex,
      omang: patient.omang ?? '',
      passportNo: patient.passportNo ?? '',
      phone: patient.phone,
      email: patient.email ?? '',
      address: patient.address ?? '',
    },
  });
  const e = formState.errors;
  const save = useMutation({
    mutationFn: (v: UpdatePatientInput) =>
      api(`/patients/${patient._id}`, { method: 'PUT', json: v }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['patients'] });
      notifications.show({ color: 'teal', message: 'Patient updated' });
      onClose();
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });
  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
      <Stack>
        {error && <Alert color="red">{error}</Alert>}
        <SimpleGrid cols={2}>
          <TextInput
            label="First name"
            withAsterisk
            {...register('firstName')}
            error={e.firstName?.message}
          />
          <TextInput
            label="Surname"
            withAsterisk
            {...register('lastName')}
            error={e.lastName?.message}
          />
          <TextInput
            label="Date of birth"
            type="date"
            withAsterisk
            {...register('dateOfBirth')}
            error={e.dateOfBirth?.message}
          />
          <Controller
            control={control}
            name="sex"
            render={({ field }) => (
              <Select
                label="Sex"
                withAsterisk
                data={[
                  { value: 'F', label: 'Female' },
                  { value: 'M', label: 'Male' },
                ]}
                value={field.value ?? null}
                onChange={(v) => field.onChange(v ?? undefined)}
                error={e.sex?.message}
              />
            )}
          />
          <TextInput label="Omang" {...register('omang')} error={e.omang?.message} />
          <TextInput label="Passport" {...register('passportNo')} />
          <TextInput label="Phone" withAsterisk {...register('phone')} error={e.phone?.message} />
          <TextInput label="Email" {...register('email')} error={e.email?.message} />
        </SimpleGrid>
        <TextInput label="Address" {...register('address')} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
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

export function PatientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [editing, { open, close }] = useDisclosure(false);
  const { data, error } = useQuery({
    queryKey: ['patients', 'detail', id],
    queryFn: () => api<PatientDetail>(`/patients/${id}`),
  });
  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!data) return <Skeleton h={400} />;
  const { patient: p, requests } = data;

  return (
    <Stack>
      <Anchor component={Link} to="/lab/patients" size="sm">
        <Group gap={4}>
          <IconArrowLeft size={14} /> All patients
        </Group>
      </Anchor>
      <Group justify="space-between">
        <Group gap="sm">
          <Title order={2}>{fullName(p)}</Title>
          <Badge variant="light" color="gray">
            {p.patientNo}
          </Badge>
        </Group>
        <Button variant="light" leftSection={<IconPencil size={16} />} onClick={open}>
          Edit details
        </Button>
      </Group>
      <Paper withBorder p="md" radius="md">
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <Field label="Date of birth">
            {dayjs(p.dateOfBirth).format('D MMM YYYY')} ({age(p.dateOfBirth)})
          </Field>
          <Field label="Sex">{p.sex === 'F' ? 'Female' : 'Male'}</Field>
          <Field label="Omang / passport">{p.omang ?? p.passportNo}</Field>
          <Field label="Phone">{p.phone}</Field>
          <Field label="Email">{p.email}</Field>
          <Field label="Address">{p.address}</Field>
          <Field label="Medical aid">
            {p.medicalAid?.medicalAidCode &&
              `${p.medicalAid.medicalAidCode} · ${p.medicalAid.memberNo ?? 'no member no.'}`}
          </Field>
          <Field label="Main member / dependant">
            {[p.medicalAid?.mainMemberName, p.medicalAid?.dependantCode]
              .filter(Boolean)
              .join(' · ')}
          </Field>
        </SimpleGrid>
      </Paper>
      <Paper withBorder radius="md">
        <Title order={4} p="md" pb={0}>
          Requests ({requests.length})
        </Title>
        <Table.ScrollContainer minWidth={640}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Request</Table.Th>
                <Table.Th>Date</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Tests</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {requests.map((r) => (
                <Table.Tr
                  key={r._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/lab/requests/${r._id}`)}
                >
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {r.requestNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>{dayjs(r.requestDate).format('D MMM YYYY')}</Table.Td>
                  <Table.Td>{r.doctorName}</Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {r.tests.map((t) => (
                        <Badge key={t.testId} size="xs" variant="light">
                          {t.code}
                        </Badge>
                      ))}
                    </Group>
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
      <Modal opened={editing} onClose={close} title="Edit patient" size="lg">
        <EditPatient patient={p} onClose={close} />
      </Modal>
    </Stack>
  );
}
