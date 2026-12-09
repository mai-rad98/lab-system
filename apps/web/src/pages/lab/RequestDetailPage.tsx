import {
  Alert,
  Anchor,
  Button,
  Grid,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconArrowLeft, IconForms, IconUser } from '@tabler/icons-react';
import type { RequestStatus } from '@lab/shared';
import dayjs from 'dayjs';
import { Link, useParams } from 'react-router';
import { useLabCatalogue, useLabRequest, type LabRequestDetail } from '../../api/requests';
import { FileViewer } from '../../components/FileViewer';
import { applyApiError } from '../../components/formError';
import { CancelRequestButton } from '../../components/intake/CancelRequestButton';
import { CollectionPanel, labelContext } from '../../components/intake/CollectionPanel';
import { ReceptionPanel } from '../../components/intake/ReceptionPanel';
import { SamplesCard } from '../../components/intake/SamplesCard';
import { RequestSummary, StatusTimeline } from '../../components/RequestSummary';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

const CANCELLABLE: RequestStatus[] = ['SUBMITTED', 'PENDING_CAPTURE', 'CAPTURED', 'REJECTED'];

/** The next step for this request, shown above the details. */
function NextStep({ detail }: { detail: LabRequestDetail }) {
  const r = detail.request;
  const { data: catalogue } = useLabCatalogue();
  switch (r.status) {
    case 'SUBMITTED':
    case 'PENDING_CAPTURE':
      return (
        <Alert
          color={r.status === 'PENDING_CAPTURE' ? 'orange' : 'blue'}
          icon={<IconForms size={18} />}
        >
          <Group justify="space-between">
            <Text size="sm">
              {r.status === 'PENDING_CAPTURE'
                ? 'Type in the scanned form and link the patient.'
                : 'Check the electronic request and link the patient.'}
            </Text>
            <Button component={Link} to={`/lab/requests/${r._id}/capture`} color="teal" size="sm">
              {r.status === 'PENDING_CAPTURE' ? 'Capture form' : 'Review and capture'}
            </Button>
          </Group>
        </Alert>
      );
    case 'CAPTURED':
    case 'REJECTED':
      return catalogue ? (
        <CollectionPanel key={detail.samples.length} detail={detail} catalogue={catalogue} />
      ) : (
        <Skeleton h={200} />
      );
    case 'COLLECTED':
      return <ReceptionPanel key={detail.samples.length} detail={detail} />;
    case 'RECEIVED':
      return (
        <Alert color="teal">
          All samples accepted. The request is ready for processing in the departments.
        </Alert>
      );
    case 'CANCELLED':
      return <Alert color="gray">Cancelled: {r.cancelReason}</Alert>;
    default:
      return null;
  }
}

export function RequestDetailPage() {
  const { id } = useParams();
  const { data, error } = useLabRequest(id);

  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!data) return <Skeleton h={400} />;
  const { request: r, file, doctor, patient, samples } = data;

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
        <Group gap="sm">
          <Text c="dimmed" size="sm">
            {r.source === 'scanned' ? 'Scanned paper form' : 'Electronic request'} · received{' '}
            {dayjs(r.createdAt).format('D MMM YYYY HH:mm')}
          </Text>
          {CANCELLABLE.includes(r.status) && (
            <CancelRequestButton requestId={r._id} requestNo={r.requestNo} />
          )}
        </Group>
      </Group>

      <NextStep detail={data} />

      <Grid>
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack>
            <RequestSummary r={r} />
            <SamplesCard samples={samples} labels={labelContext(data)} />
            {file && (
              <FileViewer
                fileId={file._id}
                mimeType={file.mimeType}
                name={file.originalName}
                height={560}
              />
            )}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            {patient && (
              <Paper withBorder p="md" radius="md">
                <Group gap="xs" mb={4}>
                  <IconUser size={16} />
                  <Title order={5}>Patient record</Title>
                </Group>
                <Anchor component={Link} to={`/lab/patients/${patient._id}`} fw={500}>
                  {patient.firstName} {patient.lastName}
                </Anchor>
                <Text size="xs" c="dimmed">
                  {patient.patientNo}
                </Text>
              </Paper>
            )}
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
