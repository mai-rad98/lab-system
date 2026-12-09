import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Drawer,
  FileButton,
  Group,
  List,
  Modal,
  NumberInput,
  Pagination,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconCheck,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { medicalAidSchema, type MedicalAidInput } from '@lab/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { api, type Paged } from '../../../api/client';
import { useMedicalAids, type MedicalAid } from '../../../api/hooks';
import { applyApiError } from '../../../components/formError';

type FormIn = z.input<typeof medicalAidSchema>;

function copayLabel(c: MedicalAid['copay']) {
  if (c.type === 'percent') return `Patient pays ${c.value}%`;
  if (c.type === 'fixed') return `Patient pays BWP ${c.value.toFixed(2)} per test`;
  return 'No co-payment';
}

function MedicalAidForm({ aid, onDone }: { aid: MedicalAid | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, MedicalAidInput>({
    resolver: zodResolver(medicalAidSchema),
    defaultValues: aid
      ? {
          code: aid.code,
          name: aid.name,
          claimsEmail: aid.claimsEmail ?? '',
          copay: aid.copay,
          requiresMemberNo: aid.requiresMemberNo,
          requiresIcd10: aid.requiresIcd10,
          active: aid.active,
        }
      : {
          code: '',
          name: '',
          claimsEmail: '',
          copay: { type: 'none', value: 0 },
          requiresMemberNo: true,
          requiresIcd10: true,
          active: true,
        },
  });
  const copayType = useWatch({ control, name: 'copay.type' });
  const e = formState.errors;
  const save = useMutation({
    mutationFn: (input: MedicalAidInput) =>
      aid
        ? api(`/medical-aids/${aid._id}`, { method: 'PUT', json: input })
        : api('/medical-aids', { method: 'POST', json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['medicalAids'] });
      notifications.show({ color: 'teal', message: 'Medical aid saved' });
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
        <SimpleGrid cols={2}>
          <TextInput
            label="Code"
            placeholder="e.g. BOMAID"
            withAsterisk
            {...register('code')}
            error={e.code?.message}
          />
          <TextInput label="Name" withAsterisk {...register('name')} error={e.name?.message} />
        </SimpleGrid>
        <TextInput
          label="Claims email"
          description="Invoices are emailed here automatically"
          placeholder="claims@scheme.co.bw"
          {...register('claimsEmail')}
          error={e.claimsEmail?.message}
        />
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Patient co-payment
          </Text>
          <Controller
            control={control}
            name="copay.type"
            render={({ field }) => (
              <SegmentedControl
                data={[
                  { value: 'none', label: 'None' },
                  { value: 'percent', label: 'Percentage' },
                  { value: 'fixed', label: 'Fixed amount per test' },
                ]}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          {copayType !== 'none' && (
            <Controller
              control={control}
              name="copay.value"
              render={({ field }) => (
                <NumberInput
                  w={200}
                  mt={4}
                  min={0}
                  max={copayType === 'percent' ? 100 : undefined}
                  decimalScale={2}
                  suffix={copayType === 'percent' ? ' %' : undefined}
                  prefix={copayType === 'fixed' ? 'BWP ' : undefined}
                  value={field.value as number}
                  onChange={field.onChange}
                  error={e.copay?.value?.message}
                />
              )}
            />
          )}
        </Stack>
        <Controller
          control={control}
          name="requiresMemberNo"
          render={({ field }) => (
            <Switch
              label="Membership number is required"
              checked={!!field.value}
              onChange={(ev) => field.onChange(ev.currentTarget.checked)}
              color="teal"
            />
          )}
        />
        <Controller
          control={control}
          name="requiresIcd10"
          render={({ field }) => (
            <Switch
              label="ICD-10 code is required on claims"
              checked={!!field.value}
              onChange={(ev) => field.onChange(ev.currentTarget.checked)}
              color="teal"
            />
          )}
        />
        <Controller
          control={control}
          name="active"
          render={({ field }) => (
            <Switch
              label="Active"
              checked={!!field.value}
              onChange={(ev) => field.onChange(ev.currentTarget.checked)}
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

interface PriceRow {
  tariffCode: string;
  description: string;
  basePrice: number | null;
  price: number;
  copaymentAbs: number;
}

function PriceEditor({
  aid,
  row,
  onSaved,
}: {
  aid: MedicalAid;
  row: PriceRow;
  onSaved: () => void;
}) {
  const [price, setPrice] = useState<number | string>(row.price);
  const save = useMutation({
    mutationFn: () =>
      api(`/medical-aids/${aid._id}/prices/${encodeURIComponent(row.tariffCode)}`, {
        method: 'PUT',
        json: { price: Number(price), copaymentAbs: row.copaymentAbs },
      }),
    onSuccess: () => {
      notifications.show({ color: 'teal', message: `${row.tariffCode} updated` });
      onSaved();
    },
    onError: (err) => notifications.show({ color: 'red', message: applyApiError(err) }),
  });
  const dirty = Number(price) !== row.price && price !== '';
  return (
    <Group gap={4} wrap="nowrap" justify="flex-end">
      <NumberInput
        size="xs"
        w={110}
        min={0}
        decimalScale={2}
        fixedDecimalScale
        hideControls
        value={price}
        onChange={setPrice}
        onKeyDown={(e) => e.key === 'Enter' && dirty && save.mutate()}
      />
      <ActionIcon
        size="sm"
        color="teal"
        variant={dirty ? 'filled' : 'subtle'}
        disabled={!dirty}
        loading={save.isPending}
        onClick={() => save.mutate()}
        aria-label="Save price"
      >
        <IconCheck size={14} />
      </ActionIcon>
    </Group>
  );
}

function PricesDrawer({ aid }: { aid: MedicalAid }) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const [newCode, setNewCode] = useState('');
  const [newPrice, setNewPrice] = useState<number | string>('');
  const key = ['prices', aid._id, debounced, page];
  const { data, isFetching } = useQuery({
    queryKey: key,
    queryFn: () =>
      api<Paged<PriceRow>>(
        `/medical-aids/${aid._id}/prices?limit=25&page=${page}&q=${encodeURIComponent(debounced)}`,
      ),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['prices', aid._id] });
    void qc.invalidateQueries({ queryKey: ['medicalAids'] });
  };
  const add = useMutation({
    mutationFn: () =>
      api(`/medical-aids/${aid._id}/prices/${encodeURIComponent(newCode.trim())}`, {
        method: 'PUT',
        json: { price: Number(newPrice) },
      }),
    onSuccess: () => {
      setNewCode('');
      setNewPrice('');
      refresh();
      notifications.show({ color: 'teal', message: 'Price added' });
    },
    onError: (err) => notifications.show({ color: 'red', message: applyApiError(err) }),
  });
  const remove = useMutation({
    mutationFn: (code: string) =>
      api(`/medical-aids/${aid._id}/prices/${encodeURIComponent(code)}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  return (
    <Stack>
      <TextInput
        placeholder="Search tariff code or description"
        leftSection={<IconSearch size={16} />}
        value={q}
        onChange={(e) => {
          setQ(e.currentTarget.value);
          setPage(1);
        }}
      />
      <Paper withBorder radius="md">
        <Table verticalSpacing={6} striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Tariff</Table.Th>
              <Table.Th>Description</Table.Th>
              <Table.Th ta="right">Base</Table.Th>
              <Table.Th ta="right">{aid.code} price</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody style={{ opacity: isFetching ? 0.6 : 1 }}>
            {data?.items.map((r) => (
              <Table.Tr key={r.tariffCode}>
                <Table.Td>
                  <Badge variant="light">{r.tariffCode}</Badge>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.description}</Text>
                </Table.Td>
                <Table.Td ta="right">
                  <Text size="sm" c="dimmed">
                    {r.basePrice?.toFixed(2) ?? '—'}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <PriceEditor
                    key={`${r.tariffCode}-${r.price}`}
                    aid={aid}
                    row={r}
                    onSaved={refresh}
                  />
                </Table.Td>
                <Table.Td>
                  <Tooltip label="Remove price">
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      color="red"
                      onClick={() =>
                        window.confirm(`Remove the ${aid.code} price for ${r.tariffCode}?`) &&
                        remove.mutate(r.tariffCode)
                      }
                      aria-label="Remove price"
                    >
                      <IconTrash size={14} />
                    </ActionIcon>
                  </Tooltip>
                </Table.Td>
              </Table.Tr>
            ))}
            {data?.items.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text c="dimmed" size="sm">
                    No prices found.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Paper>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {data?.total ?? 0} priced tariffs
        </Text>
        {data && data.total > 25 && (
          <Pagination
            size="sm"
            total={Math.ceil(data.total / 25)}
            value={page}
            onChange={setPage}
          />
        )}
      </Group>
      <Paper withBorder p="sm" radius="md">
        <Text size="sm" fw={500} mb={6}>
          Add a price
        </Text>
        <Group gap="xs" align="flex-end">
          <TextInput
            label="Tariff code"
            w={130}
            value={newCode}
            onChange={(e) => setNewCode(e.currentTarget.value)}
          />
          <NumberInput
            label="Price (BWP)"
            w={140}
            min={0}
            decimalScale={2}
            value={newPrice}
            onChange={setNewPrice}
            hideControls
          />
          <Button
            onClick={() => add.mutate()}
            loading={add.isPending}
            disabled={!newCode.trim() || newPrice === ''}
          >
            Add
          </Button>
        </Group>
      </Paper>
    </Stack>
  );
}

interface ImportResult {
  total: number;
  inserted: number;
  updated: number;
  skipped: { line: number; reason: string }[];
  medicalAidsCreated: string[];
}

export function MedicalAidsTab() {
  const qc = useQueryClient();
  const { data: aids, error } = useMedicalAids();
  const [editing, setEditing] = useState<MedicalAid | null>(null);
  const [pricesFor, setPricesFor] = useState<MedicalAid | null>(null);
  const [formOpen, form] = useDisclosure();
  const [result, setResult] = useState<ImportResult | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return api<ImportResult>('/medical-aids/prices/import', { method: 'POST', body });
    },
    onSuccess: (r) => {
      setResult(r);
      void qc.invalidateQueries({ queryKey: ['medicalAids'] });
      void qc.invalidateQueries({ queryKey: ['prices'] });
    },
    onError: (err) =>
      notifications.show({ color: 'red', title: 'Import failed', message: applyApiError(err) }),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed" maw={560}>
          The medical aids you bill, what the patient pays, and where claims are emailed. Each
          scheme has its own price list.
        </Text>
        <Group>
          <FileButton onChange={(f) => f && upload.mutate(f)} accept=".csv,text/csv">
            {(props) => (
              <Button
                {...props}
                variant="default"
                leftSection={<IconUpload size={16} />}
                loading={upload.isPending}
              >
                Import price list (CSV)
              </Button>
            )}
          </FileButton>
          <Button
            leftSection={<IconPlus size={16} />}
            color="teal"
            onClick={() => {
              setEditing(null);
              form.open();
            }}
          >
            Add medical aid
          </Button>
        </Group>
      </Group>
      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      {result && (
        <Alert
          color={result.skipped.length ? 'yellow' : 'teal'}
          withCloseButton
          onClose={() => setResult(null)}
          title="Price list imported"
        >
          <Text size="sm">
            {result.total} rows: {result.inserted} new prices, {result.updated} updated,{' '}
            {result.skipped.length} skipped.
          </Text>
          {result.medicalAidsCreated.length > 0 && (
            <Text size="sm">
              New medical aids created: {result.medicalAidsCreated.join(', ')}. Set their names and
              co-payments below.
            </Text>
          )}
          {result.skipped.length > 0 && (
            <List size="sm" mt={4}>
              {result.skipped.slice(0, 10).map((s) => (
                <List.Item key={s.line}>
                  Line {s.line}: {s.reason}
                </List.Item>
              ))}
              {result.skipped.length > 10 && (
                <List.Item>…and {result.skipped.length - 10} more</List.Item>
              )}
            </List>
          )}
        </Alert>
      )}
      <Text size="xs" c="dimmed">
        CSV columns: tariff_code, insurance_provider, price, copayment_abs
      </Text>

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {aids?.map((a) => (
          <Paper key={a._id} withBorder p="md" radius="md" opacity={a.active ? 1 : 0.6}>
            <Group justify="space-between" mb={4} wrap="nowrap">
              <Group gap="xs">
                <Badge size="lg" variant="light">
                  {a.code}
                </Badge>
                {!a.active && (
                  <Badge color="gray" size="sm">
                    Inactive
                  </Badge>
                )}
              </Group>
              <ActionIcon
                variant="subtle"
                onClick={() => {
                  setEditing(a);
                  form.open();
                }}
                aria-label={`Edit ${a.code}`}
              >
                <IconPencil size={16} />
              </ActionIcon>
            </Group>
            <Text fw={500} lineClamp={1}>
              {a.name}
            </Text>
            <Text size="sm" c="dimmed">
              {copayLabel(a.copay)}
            </Text>
            <Text size="sm" c={a.claimsEmail ? 'dimmed' : 'orange'}>
              {a.claimsEmail ?? 'No claims email set'}
            </Text>
            <Button mt="sm" variant="light" size="xs" fullWidth onClick={() => setPricesFor(a)}>
              Price list ({a.priceCount})
            </Button>
          </Paper>
        ))}
      </SimpleGrid>
      {aids?.length === 0 && (
        <Paper withBorder p="xl" radius="md">
          <Text c="dimmed" ta="center">
            No medical aids yet. Add one or import a price list.
          </Text>
        </Paper>
      )}

      <Modal
        opened={formOpen}
        onClose={form.close}
        title={editing ? `Edit ${editing.code}` : 'Add medical aid'}
      >
        <MedicalAidForm key={editing?._id ?? 'new'} aid={editing} onDone={form.close} />
      </Modal>
      <Drawer
        opened={!!pricesFor}
        onClose={() => setPricesFor(null)}
        title={pricesFor ? `${pricesFor.code} price list` : ''}
        position="right"
        size="xl"
      >
        {pricesFor && <PricesDrawer aid={pricesFor} />}
      </Drawer>
    </Stack>
  );
}
