import {
  Alert,
  Anchor,
  Box,
  Grid,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../../api/client';
import {
  useLabCatalogue,
  useLabRequest,
  type LabRequestDetail,
  type PatientRecord,
} from '../../api/requests';
import { FileViewer } from '../../components/FileViewer';
import { applyApiError } from '../../components/formError';
import { PatientMatchPanel } from '../../components/PatientMatchPanel';
import { EMPTY_PATIENT, RequestForm, type RequestFormIn } from '../../components/RequestForm';
import { UrgencyBadge } from '../../components/StatusBadge';
import { TestHistoryPanel } from '../../components/TestHistoryPanel';

/** Form defaults from what the doctor sent (electronic) or the hint given with a scan. */
function defaultsFrom(r: LabRequestDetail['request']): Partial<RequestFormIn> {
  if (r.source === 'scanned') {
    const [first = '', ...rest] = (r.patientNameHint ?? '').split(/\s+/);
    return {
      patient: { ...EMPTY_PATIENT, firstName: first, lastName: rest.join(' ') },
      urgency: r.urgency,
      requestDate: r.requestDate,
    };
  }
  const p = r.patient ?? {};
  return {
    patient: {
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      dateOfBirth: p.dateOfBirth ?? '',
      sex: p.sex,
      omang: p.omang ?? '',
      passportNo: p.passportNo ?? '',
      phone: p.phone ?? '',
      email: p.email ?? '',
      address: p.address ?? '',
    } as RequestFormIn['patient'],
    billingType: r.billing?.type ?? 'cash',
    medicalAidId: r.billing?.medicalAidId,
    memberNo: r.billing?.memberNo ?? '',
    mainMemberName: r.billing?.mainMemberName ?? '',
    dependantCode: r.billing?.dependantCode ?? '',
    testIds: r.tests.map((t) => t.testId),
    icd10Codes: r.icd10Codes.map((c) => c.code),
    clinicalNotes: r.clinicalNotes ?? '',
    urgency: r.urgency,
    requestDate: r.requestDate,
  };
}

/**
 * Capture: scanned forms open beside the form (split screen) so the admin can type them in;
 * electronic requests arrive filled in and only need checking. Either way the request is linked to
 * a patient record.
 */
export function CapturePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, error } = useLabRequest(id);
  const { data: catalogue, error: catError } = useLabCatalogue();
  const [linked, setLinked] = useState<PatientRecord | null>(null);

  if (error || catError) return <Alert color="red">{applyApiError(error ?? catError)}</Alert>;
  if (!data || !catalogue) return <Skeleton h={500} />;
  const r = data.request;
  const back = (
    <Anchor component={Link} to={`/lab/requests/${r._id}`} size="sm">
      <Group gap={4}>
        <IconArrowLeft size={14} /> Back to request
      </Group>
    </Anchor>
  );
  if (!['SUBMITTED', 'PENDING_CAPTURE'].includes(r.status))
    return (
      <Stack>
        {back}
        <Alert color="blue">This request has already been captured.</Alert>
      </Stack>
    );

  const scanned = r.source === 'scanned' && data.file;
  const form = (
    <RequestForm
      catalogue={catalogue}
      defaultValues={defaultsFrom(r)}
      icdLabels={r.icd10Codes}
      showRequestDate
      submitLabel="Capture request"
      patientAside={({ patient, fill }) => (
        <PatientMatchPanel
          patient={patient}
          fill={fill}
          selected={linked}
          onSelect={setLinked}
          fillBilling={r.source === 'scanned'}
        />
      )}
      testsAside={(testIds) => (
        <TestHistoryPanel
          patientId={linked?._id ?? null}
          testIds={testIds}
          excludeRequestId={r._id}
        />
      )}
      onSubmit={async (payload) => {
        await api(`/requests/${r._id}/capture`, {
          method: 'POST',
          json: {
            ...payload,
            requestDate: payload.requestDate ?? r.requestDate,
            patientId: linked?._id,
          },
        });
        void qc.invalidateQueries({ queryKey: ['requests'] });
        void qc.invalidateQueries({ queryKey: ['patients'] });
        notifications.show({
          color: 'teal',
          title: `${r.requestNo} captured`,
          message: 'Next: collect the samples.',
        });
        navigate(`/lab/requests/${r._id}`);
      }}
    />
  );

  return (
    <Stack>
      {back}
      <Group gap="sm">
        <Title order={2}>
          {r.source === 'scanned' ? 'Capture' : 'Review'} {r.requestNo}
        </Title>
        <UrgencyBadge urgency={r.urgency} />
        {data.doctor && (
          <Text c="dimmed" size="sm">
            from {data.doctor.name} · {data.doctor.practiceName}
          </Text>
        )}
      </Group>
      {r.source === 'electronic' && (
        <Text size="sm" c="dimmed">
          The doctor filled this request in electronically. Check the details, link the patient if
          they already exist, then capture.
        </Text>
      )}
      {r.note && (
        <Alert color="gray" variant="light">
          Doctor’s note: {r.note}
        </Alert>
      )}
      {scanned ? (
        <Grid>
          <Grid.Col span={{ base: 12, lg: 6 }}>
            <Box pos="sticky" top={76}>
              <Paper withBorder radius="md" p={4}>
                <FileViewer
                  fileId={data.file!._id}
                  mimeType={data.file!.mimeType}
                  name={data.file!.originalName}
                  height={Math.max(window.innerHeight - 160, 480)}
                />
              </Paper>
            </Box>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 6 }}>{form}</Grid.Col>
        </Grid>
      ) : (
        <Box maw={1100}>{form}</Box>
      )}
    </Stack>
  );
}
