import { Alert, Anchor, Grid, Group, Paper, Skeleton, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client';
import type { FileMeta, RequestRow } from '../../api/requests';
import { FileViewer } from '../../components/FileViewer';
import { applyApiError } from '../../components/formError';
import { RequestSummary, StatusTimeline } from '../../components/RequestSummary';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

interface Detail {
  request: RequestRow;
  file: FileMeta | null;
  doctor: {
    name: string;
    email: string;
    phone: string;
    clinic: string;
    practiceName: string;
    hpcbNumber?: string;
    practiceNumbers: { medicalAidCode: string; number: string }[];
  } | null;
}

export function RequestDetailPage() {
  const { id } = useParams();
  const { data, error } = useQuery({
    queryKey: ['requests', 'detail', id],
    queryFn: () => api<Detail>(`/requests/${id}`),
  });

  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!data) return <Skeleton h={400} />;
  const { request: r, file, doctor } = data;

  return (
    <Stack>
      <Anchor component={Link} to="/lab/requests" size="sm">
        <Group gap={4}>
          <IconArrowLeft size={14} /> All requests
        </Group>
      </Anchor>
      <Group justify="space-between">
        <Group gap="sm">
          <Title order={2}>{r.requestNo}</Title>
          <StatusBadge status={r.status} size="md" />
          <UrgencyBadge urgency={r.urgency} />
        </Group>
        <Text c="dimmed" size="sm">
          {r.source === 'scanned' ? 'Scanned paper form' : 'Electronic request'} · received{' '}
          {dayjs(r.createdAt).format('D MMM YYYY HH:mm')}
        </Text>
      </Group>
      {r.status === 'PENDING_CAPTURE' && (
        <Alert color="orange">
          This form needs to be captured. The capture screen arrives in Phase 4; for now, review the
          scan below.
        </Alert>
      )}
      {r.status === 'SUBMITTED' && (
        <Alert color="blue">
          Electronic request ready for review. Patient capture and sample collection arrive in Phase
          4.
        </Alert>
      )}

      <Grid>
        <Grid.Col span={{ base: 12, lg: file ? 6 : 8 }}>
          <RequestSummary r={r} />
        </Grid.Col>
        {file && (
          <Grid.Col span={{ base: 12, lg: 6 }}>
            <FileViewer fileId={file._id} mimeType={file.mimeType} name={file.originalName} />
          </Grid.Col>
        )}
        <Grid.Col span={{ base: 12, lg: file ? 12 : 4 }}>
          <Stack>
            {doctor && (
              <Paper withBorder p="md" radius="md">
                <Title order={5} mb="xs">
                  Requesting doctor
                </Title>
                <Text fw={500}>{doctor.name}</Text>
                <Text size="sm">
                  {doctor.practiceName} · {doctor.clinic}
                </Text>
                <Text size="sm" c="dimmed">
                  {doctor.phone} · {doctor.email}
                </Text>
                {doctor.practiceNumbers.length > 0 && (
                  <Text size="xs" c="dimmed" mt={4}>
                    Practice numbers:{' '}
                    {doctor.practiceNumbers
                      .map((p) => `${p.medicalAidCode} ${p.number}`)
                      .join(' · ')}
                  </Text>
                )}
              </Paper>
            )}
            {r.statusHistory && (
              <Paper withBorder p="md" radius="md">
                <Title order={5} mb="sm">
                  History
                </Title>
                <StatusTimeline history={r.statusHistory} />
              </Paper>
            )}
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
