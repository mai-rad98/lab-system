import {
  ActionIcon,
  Alert,
  Button,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconPrinter, IconTestPipe, IconTrash } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  collectionSchema,
  SAMPLE_TYPES,
  VOLUME_UNITS,
  type CollectionInput,
  type SampleType,
  type VolumeUnit,
} from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useFieldArray, useForm, type Path } from 'react-hook-form';
import type { z } from 'zod';
import { api, ApiError } from '../../api/client';
import type { Catalogue } from '../../api/doctor';
import { fullName, type LabRequestDetail, type SampleRow } from '../../api/requests';
import { printLabels } from '../../lib/labels';

type FormIn = z.input<typeof collectionSchema>;

const unitFor = (type: string): VolumeUnit =>
  type === 'Swab' ? 'swab' : type === 'Stool' || type === 'Tissue' ? 'g' : 'mL';

/** One suggested sample per sample type + container needed by the tests. */
export function suggestSamples(
  tests: LabRequestDetail['testsAwaitingSample'],
  catalogue: Catalogue,
): FormIn['samples'] {
  const groups = new Map<string, FormIn['samples'][number]>();
  for (const t of tests) {
    const c = catalogue.tests.find((x) => x._id === t.testId);
    const type = (c?.sampleType ?? 'Other') as SampleType;
    const key = `${type}|${c?.container ?? ''}`;
    const g = groups.get(key);
    if (g) {
      g.testIds.push(t.testId);
      g.volume = Math.max(Number(g.volume), c?.minVolumeMl ?? 0) || g.volume;
    } else {
      const unit = unitFor(type);
      groups.set(key, {
        sampleType: type,
        name: c?.container ? `${type} (${c.container})` : type,
        container: c?.container ?? '',
        volume: unit === 'mL' ? (c?.minVolumeMl ?? 2) : 1,
        volumeUnit: unit,
        testIds: [t.testId],
      });
    }
  }
  return [...groups.values()];
}

export function labelContext(d: LabRequestDetail) {
  return {
    requestNo: d.request.requestNo,
    patientName: fullName(d.request.patient) || d.request.patientNameHint || '',
    dateOfBirth: d.request.patient?.dateOfBirth,
    sex: d.request.patient?.sex,
    urgent: d.request.urgency === 'urgent',
  };
}

/** Records the samples taken (or retaken after a rejection) and prints their labels. */
export function CollectionPanel({
  detail,
  catalogue,
}: {
  detail: LabRequestDetail;
  catalogue: Catalogue;
}) {
  const qc = useQueryClient();
  const needed = detail.testsAwaitingSample;
  const recollect = detail.request.status === 'REJECTED';
  const [error, setError] = useState<string | null>(null);
  const {
    control,
    register,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, CollectionInput>({
    resolver: zodResolver(collectionSchema),
    defaultValues: { samples: suggestSamples(needed, catalogue), note: '' },
  });
  const samples = useFieldArray({ control, name: 'samples' });
  const e = formState.errors;
  const testOptions = needed.map((t) => ({ value: t.testId, label: `${t.code} · ${t.name}` }));

  const collect = useMutation({
    mutationFn: (v: CollectionInput) =>
      api<{ samples: SampleRow[] }>(`/requests/${detail.request._id}/collect`, {
        method: 'POST',
        json: v,
      }),
    onSuccess: ({ samples: created }) => {
      void qc.invalidateQueries({ queryKey: ['requests'] });
      void qc.invalidateQueries({ queryKey: ['samples'] });
      notifications.show({
        color: 'teal',
        title: `${created.length} sample${created.length === 1 ? '' : 's'} collected`,
        message: created.map((s) => s.sampleId).join(', '),
      });
      printLabels(created, labelContext(detail));
    },
    onError: (err) => {
      if (err instanceof ApiError)
        for (const d of err.details ?? [])
          if (d.path) setFieldError(d.path as Path<FormIn>, { message: d.message });
      setError(err instanceof ApiError ? err.message : 'Could not reach the server.');
    },
  });

  const onSubmit = handleSubmit(
    (v) => {
      setError(null);
      const seen = new Map<string, number>();
      v.samples.forEach((s) => s.testIds.forEach((id) => seen.set(id, (seen.get(id) ?? 0) + 1)));
      const missing = needed.filter((t) => !seen.has(t.testId));
      const twice = needed.filter((t) => (seen.get(t.testId) ?? 0) > 1);
      if (missing.length || twice.length) {
        setError(
          [
            missing.length && `No sample for: ${missing.map((t) => t.name).join(', ')}.`,
            twice.length && `In more than one sample: ${twice.map((t) => t.name).join(', ')}.`,
          ]
            .filter(Boolean)
            .join(' '),
        );
        return;
      }
      collect.mutate(v);
    },
    () => setError('Some samples need attention.'),
  );

  return (
    <Paper withBorder p="lg" radius="md">
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Group gap="xs">
            <IconTestPipe size={20} />
            <Title order={4}>
              {recollect ? 'Recollect rejected samples' : 'Sample collection'}
            </Title>
          </Group>
          <Text size="sm" c="dimmed">
            {recollect
              ? 'Only the tests whose sample was rejected need a new sample.'
              : 'One sample per tube or container. Suggested from the tests ordered; adjust as needed.'}{' '}
            Each sample gets a unique ID and a barcode label.
          </Text>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          {samples.fields.map((f, i) => (
            <Paper key={f.id} withBorder p="sm" radius="sm" bg="gray.0">
              <SimpleGrid cols={{ base: 1, sm: 2, md: 5 }} spacing="xs">
                <TextInput
                  label="Sample name"
                  withAsterisk
                  {...register(`samples.${i}.name`)}
                  error={e.samples?.[i]?.name?.message}
                />
                <Controller
                  control={control}
                  name={`samples.${i}.sampleType`}
                  render={({ field }) => (
                    <Select
                      label="Type"
                      data={[...SAMPLE_TYPES]}
                      value={field.value}
                      onChange={(v) => field.onChange(v)}
                      allowDeselect={false}
                      searchable
                    />
                  )}
                />
                <TextInput
                  label="Container"
                  placeholder="e.g. Purple top"
                  {...register(`samples.${i}.container`)}
                />
                <Group gap={4} align="flex-end" wrap="nowrap">
                  <Controller
                    control={control}
                    name={`samples.${i}.volume`}
                    render={({ field }) => (
                      <NumberInput
                        label="Volume"
                        withAsterisk
                        min={0}
                        decimalScale={2}
                        value={field.value as number}
                        onChange={(v) => field.onChange(v === '' ? undefined : Number(v))}
                        error={e.samples?.[i]?.volume?.message}
                        style={{ flex: 1 }}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name={`samples.${i}.volumeUnit`}
                    render={({ field }) => (
                      <Select
                        data={[...VOLUME_UNITS]}
                        value={field.value}
                        onChange={(v) => field.onChange(v)}
                        allowDeselect={false}
                        w={96}
                      />
                    )}
                  />
                </Group>
                <Group gap={4} align="flex-end" wrap="nowrap">
                  <Controller
                    control={control}
                    name={`samples.${i}.testIds`}
                    render={({ field }) => (
                      <MultiSelect
                        label="For tests"
                        data={testOptions}
                        value={field.value}
                        onChange={field.onChange}
                        error={e.samples?.[i]?.testIds?.message}
                        style={{ flex: 1 }}
                      />
                    )}
                  />
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    mb={4}
                    disabled={samples.fields.length === 1}
                    onClick={() => samples.remove(i)}
                    aria-label="Remove sample"
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                </Group>
              </SimpleGrid>
            </Paper>
          ))}
          <Group justify="space-between" align="flex-end">
            <Button
              variant="light"
              size="xs"
              leftSection={<IconPlus size={14} />}
              onClick={() =>
                samples.append({
                  sampleType: 'Other',
                  name: '',
                  container: '',
                  volume: 1,
                  volumeUnit: 'mL',
                  testIds: [],
                })
              }
            >
              Add sample
            </Button>
            <Textarea
              placeholder="Collection note (optional)"
              autosize
              minRows={1}
              w={360}
              {...register('note')}
            />
          </Group>
          <Group justify="flex-end">
            <Button
              type="submit"
              color="teal"
              leftSection={<IconPrinter size={16} />}
              loading={collect.isPending}
            >
              Record samples and print labels
            </Button>
          </Group>
        </Stack>
      </form>
    </Paper>
  );
}
