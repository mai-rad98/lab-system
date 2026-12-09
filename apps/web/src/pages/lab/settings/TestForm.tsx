import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Divider,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { RESULT_FIELD_TYPES, SAMPLE_TYPES, testSchema, type TestInput } from '@lab/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
} from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../api/client';
import { useDepartments, type LabTest, type Tariff } from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';
import { TariffPicker } from '../../../components/TariffPicker';

type FormIn = z.input<typeof testSchema>;

const FIELD_TYPE_LABELS: Record<(typeof RESULT_FIELD_TYPES)[number], string> = {
  numeric: 'Number',
  text: 'Free text',
  select: 'Pick from list',
};

const emptyField = (): FormIn['resultFields'][number] => ({
  key: '',
  name: '',
  type: 'numeric',
  unit: '',
  options: [],
  refRanges: [],
});

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'f_$1')
    .slice(0, 40);

/** Number input bound to react-hook-form (empty = undefined). */
function NumField({
  control,
  name,
  label,
  ...rest
}: {
  control: Control<FormIn>;
  name: string;
  label?: string;
  placeholder?: string;
  error?: string;
  min?: number;
  decimalScale?: number;
  w?: number | string;
}) {
  return (
    <Controller
      control={control}
      name={name as never}
      render={({ field }) => (
        <NumberInput
          label={label}
          value={(field.value as number | undefined) ?? ''}
          onChange={(v) => field.onChange(v === '' ? undefined : v)}
          hideControls
          {...rest}
        />
      )}
    />
  );
}

function RefRanges({
  control,
  register,
  fieldIndex,
  type,
  errors,
}: {
  control: Control<FormIn>;
  register: UseFormRegister<FormIn>;
  fieldIndex: number;
  type: string;
  errors?: FieldErrors<FormIn['resultFields'][number]>;
}) {
  const ranges = useFieldArray({ control, name: `resultFields.${fieldIndex}.refRanges` });
  const numeric = type === 'numeric';
  return (
    <Stack gap={6}>
      <Text size="sm" fw={500}>
        Reference ranges{' '}
        <Text span size="xs" c="dimmed">
          (leave age empty to apply to all ages)
        </Text>
      </Text>
      {ranges.fields.map((r, j) => {
        const e = errors?.refRanges?.[j];
        return (
          <Group key={r.id} gap="xs" align="flex-start" wrap="nowrap">
            <Controller
              control={control}
              name={`resultFields.${fieldIndex}.refRanges.${j}.sex`}
              render={({ field }) => (
                <Select
                  w={110}
                  data={[
                    { value: 'any', label: 'Any sex' },
                    { value: 'M', label: 'Male' },
                    { value: 'F', label: 'Female' },
                  ]}
                  value={field.value ?? 'any'}
                  onChange={(v) => field.onChange(v ?? 'any')}
                  allowDeselect={false}
                />
              )}
            />
            <NumField
              control={control}
              name={`resultFields.${fieldIndex}.refRanges.${j}.ageMinYears`}
              placeholder="Age from"
              w={90}
              min={0}
              error={e?.ageMinYears?.message}
            />
            <NumField
              control={control}
              name={`resultFields.${fieldIndex}.refRanges.${j}.ageMaxYears`}
              placeholder="Age to"
              w={90}
              min={0}
              error={e?.ageMaxYears?.message}
            />
            {numeric ? (
              <>
                <NumField
                  control={control}
                  name={`resultFields.${fieldIndex}.refRanges.${j}.low`}
                  placeholder="Low"
                  w={100}
                  decimalScale={4}
                  error={e?.low?.message}
                />
                <NumField
                  control={control}
                  name={`resultFields.${fieldIndex}.refRanges.${j}.high`}
                  placeholder="High"
                  w={100}
                  decimalScale={4}
                  error={e?.high?.message}
                />
              </>
            ) : (
              <TextInput
                placeholder="Normal value, e.g. Negative"
                style={{ flex: 1 }}
                {...register(`resultFields.${fieldIndex}.refRanges.${j}.normalText`)}
              />
            )}
            <ActionIcon
              variant="subtle"
              color="red"
              mt={4}
              onClick={() => ranges.remove(j)}
              aria-label="Remove range"
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        );
      })}
      <Group>
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconPlus size={12} />}
          onClick={() => ranges.append({ sex: 'any' })}
        >
          Add range
        </Button>
      </Group>
    </Stack>
  );
}

function ResultFieldCard({
  index,
  control,
  register,
  errors,
  onRemove,
  setValue,
}: {
  index: number;
  control: Control<FormIn>;
  register: UseFormRegister<FormIn>;
  errors?: FieldErrors<FormIn['resultFields'][number]>;
  onRemove: () => void;
  setValue: (name: `resultFields.${number}.key`, value: string) => void;
}) {
  const type = useWatch({ control, name: `resultFields.${index}.type` });
  const key = useWatch({ control, name: `resultFields.${index}.key` });
  return (
    <Paper withBorder p="sm" radius="md" bg="gray.0">
      <Stack gap="xs">
        <Group align="flex-start" gap="xs" wrap="nowrap">
          <TextInput
            label="Name"
            placeholder="e.g. Haemoglobin"
            withAsterisk
            style={{ flex: 2 }}
            {...register(`resultFields.${index}.name`, {
              onBlur: (e) => {
                if (!key) setValue(`resultFields.${index}.key`, slug(e.target.value));
              },
            })}
            error={errors?.name?.message}
          />
          <TextInput
            label="Key"
            description="Used in data exports"
            style={{ flex: 1 }}
            {...register(`resultFields.${index}.key`)}
            error={errors?.key?.message}
          />
          <Controller
            control={control}
            name={`resultFields.${index}.type`}
            render={({ field }) => (
              <Select
                label="Type"
                w={150}
                data={RESULT_FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_LABELS[t] }))}
                value={field.value}
                onChange={(v) => v && field.onChange(v)}
                allowDeselect={false}
              />
            )}
          />
          <Tooltip label="Remove field">
            <ActionIcon
              variant="subtle"
              color="red"
              mt={26}
              onClick={onRemove}
              aria-label="Remove field"
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
        {type === 'numeric' && (
          <Group gap="xs" align="flex-start">
            <TextInput
              label="Unit"
              placeholder="g/dL"
              w={120}
              {...register(`resultFields.${index}.unit`)}
            />
            <NumField
              control={control}
              name={`resultFields.${index}.decimals`}
              label="Decimals"
              w={90}
              min={0}
              error={errors?.decimals?.message}
            />
            <NumField
              control={control}
              name={`resultFields.${index}.criticalLow`}
              label="Critical low"
              w={120}
              decimalScale={4}
            />
            <NumField
              control={control}
              name={`resultFields.${index}.criticalHigh`}
              label="Critical high"
              w={120}
              decimalScale={4}
              error={errors?.criticalHigh?.message}
            />
          </Group>
        )}
        {type === 'select' && (
          <Controller
            control={control}
            name={`resultFields.${index}.options`}
            render={({ field }) => (
              <TagsInput
                label="Options"
                description="Press Enter after each option"
                placeholder="e.g. Positive, Negative"
                value={field.value ?? []}
                onChange={field.onChange}
                error={errors?.options?.message}
              />
            )}
          />
        )}
        <RefRanges
          control={control}
          register={register}
          fieldIndex={index}
          type={type}
          errors={errors}
        />
      </Stack>
    </Paper>
  );
}

function toForm(test: LabTest | null): FormIn {
  if (!test)
    return {
      name: '',
      code: '',
      departmentId: '',
      tariffCodes: [],
      sampleType: 'Serum',
      turnaroundHours: 24,
      resultFields: [emptyField()],
      active: true,
    };
  return {
    name: test.name,
    code: test.code,
    description: test.description ?? '',
    departmentId: test.departmentId,
    tariffCodes: test.tariffCodes,
    sampleType: test.sampleType,
    container: test.container ?? '',
    minVolumeMl: test.minVolumeMl,
    turnaroundHours: test.turnaroundHours,
    cashPrice: test.cashPrice,
    resultFields: test.resultFields.map((f) => ({
      ...f,
      unit: f.unit ?? '',
      options: f.options ?? [],
      refRanges: f.refRanges ?? [],
    })),
    active: test.active,
  };
}

export function TestForm({ test, onDone }: { test: LabTest | null; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: departments } = useDepartments();
  const [error, setError] = useState<string | null>(null);
  const { data: detail } = useQuery({
    queryKey: ['test', test?._id],
    queryFn: () => api<{ tariffs: Tariff[] }>(`/tests/${test!._id}`),
    enabled: !!test,
  });

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, TestInput>({
    resolver: zodResolver(testSchema),
    defaultValues: toForm(test),
  });
  const fields = useFieldArray({ control, name: 'resultFields' });
  const e = formState.errors;

  const save = useMutation({
    mutationFn: (input: TestInput) =>
      test
        ? api(`/tests/${test._id}`, { method: 'PUT', json: input })
        : api('/tests', { method: 'POST', json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tests'] });
      void qc.invalidateQueries({ queryKey: ['test', test?._id] });
      notifications.show({ color: 'teal', message: test ? 'Test updated' : 'Test added' });
      onDone();
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });

  if (test && !detail) return <Text c="dimmed">Loading…</Text>;

  return (
    <form
      onSubmit={handleSubmit(
        (v) => {
          setError(null);
          save.mutate(v);
        },
        () => setError('Some fields need attention.'),
      )}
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
            label="Test name"
            description="Shown on reports and invoices"
            withAsterisk
            {...register('name')}
            error={e.name?.message}
          />
          <TextInput
            label="Code"
            description="Short code, e.g. FBC"
            withAsterisk
            {...register('code')}
            error={e.code?.message}
          />
          <Controller
            control={control}
            name="departmentId"
            render={({ field }) => (
              <Select
                label="Department"
                description="Which department runs it"
                withAsterisk
                data={(departments ?? [])
                  .filter((d) => d.active || d._id === field.value)
                  .map((d) => ({ value: d._id, label: d.name }))}
                value={field.value || null}
                onChange={(v) => field.onChange(v ?? '')}
                error={e.departmentId?.message}
              />
            )}
          />
        </SimpleGrid>

        <Controller
          control={control}
          name="tariffCodes"
          render={({ field }) => (
            <TariffPicker
              value={field.value ?? []}
              onChange={field.onChange}
              error={e.tariffCodes?.message ?? e.tariffCodes?.root?.message}
              initialTariffs={detail?.tariffs}
            />
          )}
        />

        <SimpleGrid cols={{ base: 2, sm: 5 }}>
          <Controller
            control={control}
            name="sampleType"
            render={({ field }) => (
              <Select
                label="Sample type"
                withAsterisk
                data={[...SAMPLE_TYPES]}
                value={field.value}
                onChange={(v) => v && field.onChange(v)}
                allowDeselect={false}
                searchable
              />
            )}
          />
          <TextInput label="Container" placeholder="e.g. Purple top" {...register('container')} />
          <NumField
            control={control}
            name="minVolumeMl"
            label="Min volume (mL)"
            min={0}
            decimalScale={1}
            error={e.minVolumeMl?.message}
          />
          <NumField
            control={control}
            name="turnaroundHours"
            label="Turnaround (hours)"
            min={1}
            error={e.turnaroundHours?.message}
          />
          <NumField
            control={control}
            name="cashPrice"
            label="Cash price (BWP)"
            placeholder="Sum of tariffs"
            min={0}
            decimalScale={2}
            error={e.cashPrice?.message}
          />
        </SimpleGrid>
        <Textarea
          label="Notes"
          description="Patient preparation, special handling…"
          autosize
          minRows={1}
          {...register('description')}
        />

        <Divider
          label={
            <Group gap={6}>
              <Text size="sm" fw={500}>
                Result fields
              </Text>
              <Badge size="sm" variant="light">
                {fields.fields.length}
              </Badge>
            </Group>
          }
          labelPosition="left"
        />
        {(e.resultFields?.message || e.resultFields?.root?.message) && (
          <Text c="red" size="sm">
            {e.resultFields?.message ?? e.resultFields?.root?.message}
          </Text>
        )}
        <Stack gap="sm">
          {fields.fields.map((f, i) => (
            <ResultFieldCard
              key={f.id}
              index={i}
              control={control}
              register={register}
              errors={e.resultFields?.[i]}
              onRemove={() => fields.remove(i)}
              setValue={(name, value) => setValue(name, value, { shouldValidate: true })}
            />
          ))}
        </Stack>
        <Group>
          <Button
            variant="light"
            leftSection={<IconPlus size={16} />}
            onClick={() => fields.append(emptyField())}
          >
            Add result field
          </Button>
        </Group>

        <Group justify="space-between">
          <Controller
            control={control}
            name="active"
            render={({ field }) => (
              <Switch
                label="Available for new requests"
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
              Save test
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
