import {
  Alert,
  Badge,
  Button,
  Divider,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { createLabSchema, type CreateLabInput } from '@lab/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api, type Paged } from '../../api/client';
import { applyApiError } from '../../components/formError';

interface Lab {
  _id: string;
  name: string;
  code: string;
  email: string;
  phone: string;
  address?: { city?: string };
  active: boolean;
  createdAt: string;
}

type FormIn = z.input<typeof createLabSchema>;

function CreateLabForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState,
  } = useForm<FormIn, unknown, CreateLabInput>({
    resolver: zodResolver(createLabSchema),
  });
  const e = formState.errors;

  const mutation = useMutation({
    mutationFn: (input: CreateLabInput) => api('/labs', { method: 'POST', json: input }),
    onSuccess: (_d, input) => {
      void qc.invalidateQueries({ queryKey: ['labs'] });
      notifications.show({
        color: 'teal',
        title: 'Lab created',
        message: `An invite was emailed to ${input.admin.email}.`,
      });
      onDone();
    },
    onError: (err) => setError(applyApiError(err, setFieldError)),
  });

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setError(null);
        mutation.mutate(v);
      })}
      noValidate
    >
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Lab name" withAsterisk {...register('name')} error={e.name?.message} />
          <TextInput
            label="Lab code"
            description="2–6 characters, used as the sample ID prefix"
            withAsterisk
            {...register('code')}
            error={e.code?.message}
          />
          <TextInput
            label="Lab email"
            type="email"
            withAsterisk
            {...register('email')}
            error={e.email?.message}
          />
          <TextInput
            label="Lab phone"
            placeholder="e.g. 72904005"
            withAsterisk
            {...register('phone')}
            error={e.phone?.message}
          />
          <TextInput label="Address" placeholder="Plot / street" {...register('address.line1')} />
          <TextInput label="City / town" {...register('address.city')} />
        </SimpleGrid>
        <Divider label="First lab administrator (receives an invite email)" labelPosition="left" />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Full name"
            withAsterisk
            {...register('admin.name')}
            error={e.admin?.name?.message}
          />
          <TextInput
            label="Email"
            type="email"
            withAsterisk
            {...register('admin.email')}
            error={e.admin?.email?.message}
          />
        </SimpleGrid>
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" color="teal" loading={mutation.isPending}>
            Create lab and send invite
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function LabsPage() {
  const [opened, { open, close }] = useDisclosure();
  const { data, isLoading, error } = useQuery({
    queryKey: ['labs'],
    queryFn: () => api<Paged<Lab>>('/labs?limit=100'),
  });

  return (
    <Stack>
      <Group justify="space-between">
        <div>
          <Title order={2}>Labs</Title>
          <Text c="dimmed" size="sm">
            Laboratories using the platform
          </Text>
        </div>
        <Button leftSection={<IconPlus size={16} />} color="teal" onClick={open}>
          New lab
        </Button>
      </Group>

      {error && <Alert color="red">{applyApiError(error)}</Alert>}
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={640}>
          <Table striped highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Code</Table.Th>
                <Table.Th>Email</Table.Th>
                <Table.Th>Phone</Table.Th>
                <Table.Th>City</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed">Loading…</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed">No labs yet. Create the first one.</Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((lab) => (
                <Table.Tr key={lab._id}>
                  <Table.Td fw={500}>{lab.name}</Table.Td>
                  <Table.Td>
                    <Badge variant="outline" color="gray">
                      {lab.code}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{lab.email}</Table.Td>
                  <Table.Td>{lab.phone}</Table.Td>
                  <Table.Td>{lab.address?.city ?? '—'}</Table.Td>
                  <Table.Td>
                    <Badge color={lab.active ? 'teal' : 'gray'} variant="light">
                      {lab.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>

      <Modal opened={opened} onClose={close} title="New lab" size="lg">
        <CreateLabForm onDone={close} />
      </Modal>
    </Stack>
  );
}
