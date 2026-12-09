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
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BILLING_TYPES,
  patientSchema,
  URGENCIES,
  type BillingInput,
  type PatientInput,
} from '@lab/shared';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type Path } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../api/client';
import type { Catalogue } from '../api/doctor';
import { Icd10Picker } from './Icd10Picker';
import { TestPicker } from './TestPicker';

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
    requestDate: z.string().optional(),
  })
  .refine((v) => v.billingType === 'cash' || !!v.medicalAidId, {
    path: ['medicalAidId'],
    message: 'Choose the medical aid',
  });
export type RequestFormIn = z.input<typeof formSchema>;
type FormOut = z.output<typeof formSchema>;

export interface RequestPayload {
  patient: PatientInput;
  billing: BillingInput;
  testIds: string[];
  icd10Codes: string[];
  clinicalNotes?: string;
  urgency: (typeof URGENCIES)[number];
  requestDate?: string;
}

/** Values another component may push into the form (e.g. from a matched patient record). */
export type RequestFormFill = Partial<
  Pick<
    RequestFormIn,
    'patient' | 'billingType' | 'medicalAidId' | 'memberNo' | 'mainMemberName' | 'dependantCode'
  >
>;

/** API error paths use the nested billing object; map them back to the flat form. */
const toFormPath = (p: string) => p.replace(/^billing\./, '');

export const EMPTY_PATIENT = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  phone: '',
  omang: '',
  passportNo: '',
  email: '',
  address: '',
} as RequestFormIn['patient'];

/**
 * The test request form, shared by the doctor (new request) and the lab (capture). Errors returned
 * by the API are mapped back onto the fields.
 */
export function RequestForm({
  catalogue,
  defaultValues,
  submitLabel,
  showRequestDate,
  onSubmit: submitPayload,
  onApiError,
  patientAside,
  testsAside,
  icdLabels,
}: {
  catalogue: Catalogue;
  defaultValues?: Partial<RequestFormIn>;
  submitLabel: string;
  showRequestDate?: boolean;
  onSubmit: (payload: RequestPayload) => Promise<unknown>;
  /** Lets the caller react to an API error (e.g. a duplicate Omang) after fields are marked. */
  onApiError?: (err: ApiError) => void;
  patientAside?: (ctx: {
    patient: Partial<RequestFormIn['patient']>;
    fill: (v: RequestFormFill) => void;
  }) => ReactNode;
  testsAside?: (testIds: string[]) => ReactNode;
  icdLabels?: { code: string; description: string }[];
}) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError: setFieldError,
    formState,
  } = useForm<RequestFormIn, unknown, FormOut>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patient: EMPTY_PATIENT,
      billingType: catalogue.medicalAids.length ? 'medical_aid' : 'cash',
      testIds: [],
      icd10Codes: [],
      urgency: 'routine',
      ...defaultValues,
    },
  });
  const billingType = useWatch({ control, name: 'billingType' });
  const aidId = useWatch({ control, name: 'medicalAidId' });
  const testIds = useWatch({ control, name: 'testIds' });
  const watchedPatient = useWatch({ control, name: 'patient' });
  const aid = catalogue.medicalAids.find((a) => a._id === aidId);
  const e = formState.errors;

  const fill = (v: RequestFormFill) => {
    const opts = { shouldDirty: true, shouldValidate: formState.isSubmitted };
    if (v.patient)
      for (const [k, val] of Object.entries(v.patient))
        setValue(`patient.${k}` as Path<RequestFormIn>, (val ?? '') as never, opts);
    for (const k of [
      'billingType',
      'medicalAidId',
      'memberNo',
      'mainMemberName',
      'dependantCode',
    ] as const)
      if (v[k] !== undefined) setValue(k, v[k] as never, opts);
  };

  const onSubmit = handleSubmit(
    async (v) => {
      setError(null);
      // Scheme-specific rules, checked before sending for instant feedback.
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
      try {
        await submitPayload({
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
          requestDate: v.requestDate || undefined,
        });
      } catch (err) {
        if (err instanceof ApiError) {
          for (const d of err.details ?? [])
            if (d.path)
              setFieldError(toFormPath(d.path) as Path<RequestFormIn>, { message: d.message });
          setError(err.message);
          onApiError?.(err);
        } else setError('Could not reach the server. Check your connection and try again.');
      }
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
          {patientAside?.({ patient: watchedPatient, fill })}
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
            {testsAside?.(testIds)}
            <Controller
              control={control}
              name="icd10Codes"
              render={({ field }) => (
                <Icd10Picker
                  initialLabels={icdLabels}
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
            {showRequestDate && (
              <TextInput
                label="Request date"
                description="The date on the doctor's form"
                type="date"
                w={240}
                withAsterisk
                {...register('requestDate')}
                error={e.requestDate?.message}
              />
            )}
          </Stack>
        </Paper>

        <Group justify="flex-end">
          <Button type="submit" color="teal" size="md" loading={formState.isSubmitting}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
