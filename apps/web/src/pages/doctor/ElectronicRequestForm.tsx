import {
  Alert,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { zodResolver } from '@hookform/resolvers/zod';
import { BILLING_TYPES, patientSchema, URGENCIES, type ElectronicRequestInput } from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch, type Path } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { api, ApiError } from '../../api/client';
import type { Catalogue } from '../../api/doctor';
import { Icd10Picker } from '../../components/Icd10Picker';
import { TestPicker } from '../../components/TestPicker';

/** Flat form shape (easier for inputs); converted to the API's billing union on submit. */
const formSchema = z
  .object({
    patient: patientSchema,
    billingType: z.enum(BILLING_TYPES),
    medicalAidId: z.string().optional(),
    memberNo: z.string().trim().optional(),
    mainMemberName: z.string().trim().optional(),
    dependantCode: z.string().trim().optional(),
    testIds: z.array(z.string()).min(1, 'Choose at least one test'),
    icd10Codes: z.array(z.string()),
    clinicalNotes: z.string().trim().max(2000).optional(),
    urgency: z.enum(URGENCIES),
  })
  .refine((v) => v.billingType === 'cash' || !!v.medicalAidId, {
    path: ['medicalAidId'],
    message: 'Choose the medical aid',
  });
type FormIn = z.input<typeof formSchema>;
type FormOut = z.output<typeof formSchema>;

/** API error paths use the nested billing object; map them back to the flat form. */
const toFormPath = (p: string) =>
  p.replace(/^billing\./, '').replace(/^medicalAidId$/, 'medicalAidId');

export function ElectronicRequestForm({
  labId,
  catalogue,
}: {
  labId: string;
  catalogue: Catalogue;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patient: {
        firstName: '',
        lastName: '',
        dateOfBirth: '',
        phone: '',
        omang: '',
        passportNo: '',
        email: '',
        address: '',
      } as FormIn['patient'],
      billingType: catalogue.medicalAids.length ? 'medical_aid' : 'cash',
      testIds: [],
      icd10Codes: [],
      urgency: 'routine',
    },
  });
  const billingType = useWatch({ control, name: 'billingType' });
  const aidId = useWatch({ control, name: 'medicalAidId' });
  const aid = catalogue.medicalAids.find((a) => a._id === aidId);
  const e = formState.errors;

  const submit = useMutation({
    mutationFn: (v: FormOut) => {
      const payload: ElectronicRequestInput = {
        labId,
        patient: v.patient,
        billing:
          v.billingType === 'cash'
            ? { type: 'cash' }
            : {
                type: 'medical_aid',
                medicalAidId: v.medicalAidId!,
                memberNo: v.memberNo || undefined,
                mainMemberName: v.mainMemberName || undefined,
                dependantCode: v.dependantCode || undefined,
              },
        testIds: v.testIds,
        icd10Codes: v.icd10Codes,
        clinicalNotes: v.clinicalNotes || undefined,
        urgency: v.urgency,
      };
      return api<{ request: { _id: string; requestNo: string } }>('/doctor/requests', {
        method: 'POST',
        json: payload,
      });
    },
    onSuccess: ({ request }) => {
      void qc.invalidateQueries({ queryKey: ['doctor', 'requests'] });
      notifications.show({
        color: 'teal',
        title: 'Request sent',
        message: `${request.requestNo} is with the lab.`,
      });
      navigate(`/doctor/requests/${request._id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details?.length) {
        for (const d of err.details)
          setFieldError(toFormPath(d.path) as Path<FormIn>, { message: d.message });
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not send the request. Check your connection.',
      );
    },
  });

  const onSubmit = handleSubmit(
    (v) => {
      setError(null);
      // Scheme-specific rules, checked before sending so the doctor gets instant feedback.
      if (v.billingType === 'medical_aid' && aid) {
        let blocked = false;
        if (aid.requiresMemberNo && !v.memberNo) {
          setFieldError('memberNo', { message: `${aid.code} requires the membership number` });
          blocked = true;
        }
        if (aid.requiresIcd10 && !v.icd10Codes.length) {
          setFieldError('icd10Codes', { message: `${aid.code} requires at least one ICD-10 code` });
          blocked = true;
        }
        if (blocked) return;
      }
      submit.mutate(v);
    },
    () => setError('Some fields need attention.'),
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Paper withBorder p="lg" radius="md">
          <Title order={4} mb="sm">
            Patient
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <TextInput
              label="First name"
              withAsterisk
              {...register('patient.firstName')}
              error={e.patient?.firstName?.message}
            />
            <TextInput
              label="Surname"
              withAsterisk
              {...register('patient.lastName')}
              error={e.patient?.lastName?.message}
            />
            <TextInput
              label="Date of birth"
              type="date"
              withAsterisk
              {...register('patient.dateOfBirth')}
              error={e.patient?.dateOfBirth?.message}
            />
            <Controller
              control={control}
              name="patient.sex"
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
                  error={e.patient?.sex?.message}
                />
              )}
            />
            <TextInput
              label="Omang"
              placeholder="9 digits"
              {...register('patient.omang')}
              error={e.patient?.omang?.message}
            />
            <TextInput label="Passport (non-citizens)" {...register('patient.passportNo')} />
            <TextInput
              label="Phone"
              placeholder="71234567"
              withAsterisk
              {...register('patient.phone')}
              error={e.patient?.phone?.message}
            />
            <TextInput
              label="Email"
              {...register('patient.email')}
              error={e.patient?.email?.message}
            />
            <TextInput label="Address" {...register('patient.address')} />
          </SimpleGrid>
        </Paper>

        <Paper withBorder p="lg" radius="md">
          <Title order={4} mb="sm">
            Billing
          </Title>
          <Controller
            control={control}
            name="billingType"
            render={({ field }) => (
              <SegmentedControl
                data={[
                  {
                    value: 'medical_aid',
                    label: 'Medical aid',
                    disabled: !catalogue.medicalAids.length,
                  },
                  { value: 'cash', label: 'Cash / self-paying' },
                ]}
                value={field.value}
                onChange={field.onChange}
                mb="sm"
              />
            )}
          />
          {billingType === 'medical_aid' && (
            <SimpleGrid cols={{ base: 1, sm: 4 }}>
              <Controller
                control={control}
                name="medicalAidId"
                render={({ field }) => (
                  <Select
                    label="Medical aid"
                    withAsterisk
                    data={catalogue.medicalAids.map((a) => ({ value: a._id, label: a.code }))}
                    value={field.value ?? null}
                    onChange={(v) => field.onChange(v ?? undefined)}
                    error={e.medicalAidId?.message}
                  />
                )}
              />
              <TextInput
                label="Member number"
                withAsterisk={aid?.requiresMemberNo}
                {...register('memberNo')}
                error={e.memberNo?.message}
              />
              <TextInput
                label="Main member name"
                description="If the patient is a dependant"
                {...register('mainMemberName')}
              />
              <TextInput label="Dependant code" {...register('dependantCode')} />
            </SimpleGrid>
          )}
        </Paper>

        <Paper withBorder p="lg" radius="md">
          <Title order={4} mb="sm">
            Tests and diagnosis
          </Title>
          <Stack>
            <Controller
              control={control}
              name="testIds"
              render={({ field }) => (
                <TestPicker
                  catalogue={catalogue}
                  value={field.value}
                  onChange={field.onChange}
                  error={e.testIds?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="icd10Codes"
              render={({ field }) => (
                <Icd10Picker
                  value={field.value}
                  onChange={field.onChange}
                  error={e.icd10Codes?.message}
                  required={billingType === 'medical_aid' && !!aid?.requiresIcd10}
                />
              )}
            />
            <Textarea
              label="Clinical notes"
              description="Symptoms, history, medication: helps the lab and supports the medical aid claim"
              autosize
              minRows={3}
              {...register('clinicalNotes')}
              error={e.clinicalNotes?.message}
            />
            <Controller
              control={control}
              name="urgency"
              render={({ field }) => (
                <Stack gap={4}>
                  <Text size="sm" fw={500}>
                    Urgency
                  </Text>
                  <SegmentedControl
                    data={[
                      { value: 'routine', label: 'Routine' },
                      { value: 'urgent', label: 'Urgent' },
                    ]}
                    value={field.value}
                    onChange={field.onChange}
                    color={field.value === 'urgent' ? 'red' : undefined}
                    w={240}
                  />
                </Stack>
              )}
            />
          </Stack>
        </Paper>

        <Group justify="flex-end">
          <Button type="submit" color="teal" size="md" loading={submit.isPending}>
            Send request
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
