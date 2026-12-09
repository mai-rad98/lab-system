import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateDoctorSchema, type UpdateDoctorInput } from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../api/client';
import { useDoctorMe, type DoctorProfile } from '../../api/doctor';
import { applyApiError } from '../../components/formError';

type FormIn = z.input<typeof updateDoctorSchema>;
const SCHEMES = ['BOMAID', 'BPOMAS', 'BOTSOGO', 'PULA'];

function ProfileForm({ doctor }: { doctor: DoctorProfile }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, UpdateDoctorInput>({
    resolver: zodResolver(updateDoctorSchema),
    defaultValues: {
      name: doctor.name,
      phone: doctor.phone,
      clinic: doctor.clinic,
      practiceName: doctor.practiceName,
      hpcbNumber: doctor.hpcbNumber ?? '',
      practiceNumbers: doctor.practiceNumbers,
    },
  });
  const practice = useFieldArray({ control, name: 'practiceNumbers' });
  const e = formState.errors;
  const save = useMutation({
    mutationFn: (v: UpdateDoctorInput) => api('/doctor/me', { method: 'PUT', json: v }),
    onSuccess: (_r, v) => {
      void qc.invalidateQueries({ queryKey: ['doctor', 'me'] });
      reset({ ...v, hpcbNumber: v.hpcbNumber ?? '' });
      notifications.show({ color: 'teal', message: 'Profile saved' });
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });
  const schemes = [
    ...new Set([...SCHEMES, ...doctor.practiceNumbers.map((p) => p.medicalAidCode)]),
  ];

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setError(null);
        save.mutate(v);
      })}
      noValidate
    >
      <Paper withBorder p="lg" radius="md">
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label="Full name"
              withAsterisk
              {...register('name')}
              error={e.name?.message}
            />
            <TextInput
              label="Email"
              value={doctor.email}
              disabled
              description="Contact a lab to change your login email"
            />
            <TextInput label="Phone" withAsterisk {...register('phone')} error={e.phone?.message} />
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
          <Text size="sm" fw={500}>
            Practice numbers per medical aid
          </Text>
          {practice.fields.map((f, i) => (
            <Group key={f.id} wrap="nowrap" align="flex-start">
              <Controller
                control={control}
                name={`practiceNumbers.${i}.medicalAidCode`}
                render={({ field }) => (
                  <Select
                    placeholder="Medical aid"
                    data={schemes}
                    value={field.value || null}
                    onChange={(v) => field.onChange(v ?? '')}
                    searchable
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
          <Group justify="flex-end">
            <Button
              type="submit"
              color="teal"
              loading={save.isPending}
              disabled={!formState.isDirty}
            >
              Save profile
            </Button>
          </Group>
        </Stack>
      </Paper>
    </form>
  );
}

export function DoctorProfilePage() {
  const { data: doctor, error } = useDoctorMe();
  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!doctor) return <Skeleton h={300} />;
  return (
    <Stack maw={900}>
      <Title order={2}>My profile</Title>
      <ProfileForm doctor={doctor} />
      <Paper withBorder p="lg" radius="md">
        <Title order={4} mb="xs">
          Laboratories
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          Labs that have registered you. To add a lab, ask it to register you with your email
          address.
        </Text>
        <Stack gap="xs">
          {doctor.labs.map((l) => (
            <Group key={l.labId} justify="space-between">
              <div>
                <Text fw={500}>{l.name}</Text>
                {l.phone && (
                  <Text size="xs" c="dimmed">
                    {l.phone}
                  </Text>
                )}
              </div>
              <Badge color={l.acceptingRequests ? 'teal' : 'gray'} variant="light">
                {l.acceptingRequests ? 'Accepting requests' : 'Not accepting requests'}
              </Badge>
            </Group>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
