import { Badge, Button, Group, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { QUALITY_CHECK_LABELS } from '@lab/shared';
import dayjs from 'dayjs';
import type { SampleRow } from '../../api/requests';
import { printLabels, type LabelContext } from '../../lib/labels';
import { SampleStatusBadge } from './SampleStatusBadge';

const who = (u?: { name: string } | string) => (u && typeof u === 'object' ? u.name : '');

/** All samples of a request, with reception results. Lab staff can reprint labels. */
export function SamplesCard({ samples, labels }: { samples: SampleRow[]; labels?: LabelContext }) {
  if (!samples.length) return null;
  const live = samples.filter((s) => s.status !== 'rejected');
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between" mb="xs">
        <Title order={5}>Samples</Title>
        {labels && live.length > 0 && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPrinter size={14} />}
            onClick={() => printLabels(live, labels)}
          >
            Print labels
          </Button>
        )}
      </Group>
      <Table.ScrollContainer minWidth={600}>
        <Table verticalSpacing="xs" fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Sample ID</Table.Th>
              <Table.Th>Sample</Table.Th>
              <Table.Th>Tests</Table.Th>
              <Table.Th>Collected</Table.Th>
              <Table.Th>Reception</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {samples.map((s) => (
              <Table.Tr key={s._id} style={s.status === 'rejected' ? { opacity: 0.85 } : undefined}>
                <Table.Td>
                  <Text
                    ff="monospace"
                    fw={600}
                    size="sm"
                    td={s.status === 'rejected' ? 'line-through' : undefined}
                  >
                    {s.sampleId}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {s.name}
                  <Text size="xs" c="dimmed">
                    {s.volume} {s.volumeUnit}
                    {s.container ? ` · ${s.container}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Group gap={4}>
                    {s.tests.map((t) => (
                      <Badge key={t.testId} size="xs" variant="light">
                        {t.code}
                      </Badge>
                    ))}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="xs">{dayjs(s.collectedAt).format('D MMM HH:mm')}</Text>
                  <Text size="xs" c="dimmed">
                    {who(s.collectedBy)}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Stack gap={2}>
                    <SampleStatusBadge status={s.status} />
                    {s.reception?.reason && <Text size="xs">{s.reception.reason}</Text>}
                    {!!s.reception?.checks?.length && (
                      <Text size="xs" c="dimmed">
                        Noted: {s.reception.checks.map((c) => QUALITY_CHECK_LABELS[c]).join(', ')}
                      </Text>
                    )}
                    {s.reception?.receivedAt && (
                      <Text size="xs" c="dimmed">
                        {dayjs(s.reception.receivedAt).format('D MMM HH:mm')}{' '}
                        {who(s.reception.receivedBy)}
                      </Text>
                    )}
                  </Stack>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}
