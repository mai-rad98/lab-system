import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  INVOICE_TRIGGER_LABELS,
  INVOICE_TRIGGERS,
  labProfileSchema,
  type LabProfileInput,
} from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../api/client';
import { useLab, useMedicalAids, type Lab } from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';

type FormIn = z.input<typeof labProfileSchema>;

function toForm(lab: Lab): FormIn {
  return {
    name: lab.name,
    email: lab.email,
    phone: lab.phone,
    address: {
      line1: lab.address?.line1 ?? '',
      line2: lab.address?.line2 ?? '',
      city: lab.address?.city ?? '',
    },
    banking: {
      bankName: lab.banking?.bankName ?? '',
      accountName: lab.banking?.accountName ?? '',
      accountNumber: lab.banking?.accountNumber ?? '',
      branch: lab.banking?.branch ?? '',
      branchCode: lab.banking?.branchCode ?? '',
      swiftCode: lab.banking?.swiftCode ?? '',
    },
    practiceNumbers: lab.practiceNumbers ?? [],
    settings: lab.settings,
  };
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Paper withBorder p="lg" radius="md">
      <Title order={4}>{title}</Title>
      {description && (
        <Text size="sm" c="dimmed" mb="md">
          {description}
        </Text>
      )}
      {!description && <div style={{ height: 12 }} />}
      {children}
    </Paper>
  );
}

function ProfileForm({ lab }: { lab: Lab }) {
  const qc = useQueryClient();
  const { data: aids } = useMedicalAids();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, LabProfileInput>({
    resolver: zodResolver(labProfileSchema),
    defaultValues: toForm(lab),
  });
  const practice = useFieldArray({ control, name: 'practiceNumbers' });
  const e = formState.errors;

  const save = useMutation({
    mutationFn: (input: LabProfileInput) =>
      api<{ lab: Lab }>('/labs/current', { method: 'PUT', json: input }),
    onSuccess: ({ lab }) => {
      qc.setQueryData(['lab'], lab);
      reset(toForm(lab));
      notifications.show({ color: 'teal', message: 'Lab profile saved' });
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });

  const aidOptions = (aids ?? []).map((a) => ({ value: a.code, label: `${a.code} – ${a.name}` }));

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
        <Section
          title="Contact details"
          description={`Lab code ${lab.code} is used as the sample ID prefix and can't be changed.`}
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label="Lab name"
              withAsterisk
              {...register('name')}
              error={e.name?.message}
            />
            <TextInput label="Email" withAsterisk {...register('email')} error={e.email?.message} />
            <TextInput label="Phone" withAsterisk {...register('phone')} error={e.phone?.message} />
            <TextInput
              label="Address line 1"
              placeholder="Plot / street"
              {...register('address.line1')}
            />
            <TextInput label="Address line 2" {...register('address.line2')} />
            <TextInput label="City / town" {...register('address.city')} />
          </SimpleGrid>
        </Section>

        <Section
          title="Banking details"
          description="Printed on invoices so patients and medical aids can pay you."
        >
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <TextInput label="Bank" {...register('banking.bankName')} />
            <TextInput label="Account name" {...register('banking.accountName')} />
            <TextInput label="Account number" {...register('banking.accountNumber')} />
            <TextInput label="Branch" {...register('banking.branch')} />
            <TextInput label="Branch code" {...register('banking.branchCode')} />
            <TextInput label="SWIFT code" {...register('banking.swiftCode')} />
          </SimpleGrid>
        </Section>

        <Section
          title="Practice numbers"
          description="Your lab's practice number with each medical aid, printed on invoices and claims."
        >
          <Stack gap="xs">
            {practice.fields.map((field, i) => (
              <Group key={field.id} align="flex-start" wrap="nowrap">
                <Controller
                  control={control}
                  name={`practiceNumbers.${i}.medicalAidCode`}
                  render={({ field: f }) => (
                    <Select
                      placeholder="Medical aid"
                      data={aidOptions}
                      value={f.value || null}
                      onChange={(v) => f.onChange(v ?? '')}
                      searchable
                      style={{ flex: 1 }}
                      error={e.practiceNumbers?.[i]?.medicalAidCode?.message}
                    />
                  )}
                />
                <TextInput
                  placeholder="Practice number"
                  style={{ flex: 1 }}
                  {...register(`practiceNumbers.${i}.number`)}
                  error={e.practiceNumbers?.[i]?.number?.message}
                />
                <ActionIcon
                  variant="subtle"
                  color="red"
                  size="lg"
                  onClick={() => practice.remove(i)}
                  aria-label="Remove practice number"
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            ))}
            {e.practiceNumbers?.root?.message && (
              <Text c="red" size="sm">
                {e.practiceNumbers.root.message}
              </Text>
            )}
            {e.practiceNumbers?.message && (
              <Text c="red" size="sm">
                {e.practiceNumbers.message}
              </Text>
            )}
            <Group>
              <Button
                variant="light"
                leftSection={<IconPlus size={16} />}
                onClick={() => practice.append({ medicalAidCode: '', number: '' })}
              >
                Add practice number
              </Button>
            </Group>
          </Stack>
        </Section>

        <Section title="Billing and workflow">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Controller
              control={control}
              name="settings.invoiceTrigger"
              render={({ field }) => (
                <Select
                  label="Create the invoice"
                  data={INVOICE_TRIGGERS.map((t) => ({
                    value: t,
                    label: INVOICE_TRIGGER_LABELS[t],
                  }))}
                  value={field.value}
                  onChange={(v) => v && field.onChange(v)}
                  allowDeselect={false}
                />
              )}
            />
            <Controller
              control={control}
              name="settings.invoiceDueDays"
              render={({ field }) => (
                <NumberInput
                  label="Invoice due after (days)"
                  min={0}
                  max={180}
                  value={field.value as number}
                  onChange={field.onChange}
                  error={e.settings?.invoiceDueDays?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="settings.vatRate"
              render={({ field }) => (
                <NumberInput
                  label="VAT on lab tests (%)"
                  description="Medical lab services are usually zero-rated"
                  min={0}
                  max={100}
                  decimalScale={2}
                  value={field.value as number}
                  onChange={field.onChange}
                  error={e.settings?.vatRate?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="settings.repeatTestWarningDays"
              render={({ field }) => (
                <NumberInput
                  label="Warn about repeat tests within (days)"
                  description="Shown when capturing a request for a patient"
                  min={0}
                  max={365}
                  value={field.value as number}
                  onChange={field.onChange}
                  error={e.settings?.repeatTestWarningDays?.message}
                />
              )}
            />
          </SimpleGrid>
          <Controller
            control={control}
            name="settings.requireSecondVerifier"
            render={({ field }) => (
              <Switch
                mt="md"
                label="Results must be verified by a different scientist from the one who entered them"
                checked={field.value}
                onChange={(ev) => field.onChange(ev.currentTarget.checked)}
                color="teal"
              />
            )}
          />
        </Section>

        <Group justify="flex-end">
          <Button
            variant="default"
            onClick={() => reset(toForm(lab))}
            disabled={!formState.isDirty}
          >
            Discard changes
          </Button>
          <Button type="submit" color="teal" loading={save.isPending} disabled={!formState.isDirty}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function LabProfileTab() {
  const { data: lab, error } = useLab();
  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!lab) return <Skeleton h={400} radius="md" />;
  return <ProfileForm lab={lab} />;
}
