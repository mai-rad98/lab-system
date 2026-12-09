import { Alert, Anchor, Grid, Group, Paper, Skeleton, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client';
import type { FileMeta, RequestRow, SampleRow } from '../../api/requests';
import { SamplesCard } from '../../components/intake/SamplesCard';
import { FileViewer } from '../../components/FileViewer';
import { applyApiError } from '../../components/formError';
import { RequestSummary, StatusTimeline } from '../../components/RequestSummary';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

export function DoctorRequestDetailPage() {
  const { id } = useParams();
  const { data, error } = useQuery({
    queryKey: ['doctor', 'requests', 'detail', id],
    queryFn: () =>
      api<{
        request: RequestRow & { labPhone?: string; cancelReason?: string };
        file: FileMeta | null;
        samples: SampleRow[];
      }>(`/doctor/requests/${id}`),
  });
  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!data) return <Skeleton h={400} />;
  const { request: r, file, samples } = data;
  const rejected = samples.filter((s) => s.status === 'rejected');

  return (
    <Stack>
      <Anchor component={Link} to="/doctor" size="sm">
        <Group gap={4}>
          <IconArrowLeft size={14} /> My requests
        </Group>
      </Anchor>
      <Group justify="space-between">
        <Group gap="sm">
          <Title order={2}>{r.requestNo}</Title>
          <StatusBadge status={r.status} size="md" />
          <UrgencyBadge urgency={r.urgency} />
        </Group>
        <Text size="sm" c="dimmed">
          Sent to {r.labName}
          {r.labPhone ? ` (${r.labPhone})` : ''} on {dayjs(r.createdAt).format('D MMM YYYY HH:mm')}
        </Text>
      </Group>
      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack>
            {r.status === 'REJECTED' && (
              <Alert color="red" title="New sample needed">
                {rejected.map((s) => (
                  <Text key={s._id} size="sm">
                    {s.name} ({s.sampleId}): {s.reception?.reason}
                  </Text>
                ))}
                <Text size="sm" mt={4}>
                  Please arrange for the patient to give a new sample.
                </Text>
              </Alert>
            )}
            {r.status === 'CANCELLED' && r.cancelReason && (
              <Alert color="gray">Cancelled by the lab: {r.cancelReason}</Alert>
            )}
            <RequestSummary r={r} />
            <SamplesCard samples={samples} />
            {file && (
              <FileViewer
                fileId={file._id}
                mimeType={file.mimeType}
                name={file.originalName}
                height={520}
              />
            )}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          {r.statusHistory && (
            <Paper withBorder p="md" radius="md">
              <Title order={5} mb="sm">
                Progress
              </Title>
              <StatusTimeline history={r.statusHistory} />
            </Paper>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
