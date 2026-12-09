import { Badge, Group, Paper, SimpleGrid, Stack, Text, Timeline, Title } from '@mantine/core';
import { REQUEST_STATUS_LABELS } from '@lab/shared';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import type { RequestRow } from '../api/requests';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
        {label}
      </Text>
      <Text size="sm">{children || '—'}</Text>
    </div>
  );
}

export function age(dob?: string) {
  if (!dob) return '';
  return `${dayjs().diff(dayjs(dob), 'year')} y`;
}

/** Read-only view of what the doctor submitted. */
export function RequestSummary({ r }: { r: RequestRow }) {
  const p = r.patient;
  return (
    <Stack>
      {p?.lastName ? (
        <Paper withBorder p="md" radius="md">
          <Title order={5} mb="xs">
            Patient
          </Title>
          <SimpleGrid cols={{ base: 2, sm: 4 }}>
            <Field label="Name">
              {p.firstName} {p.lastName}
            </Field>
            <Field label="Date of birth">
              {p.dateOfBirth &&
                `${dayjs(p.dateOfBirth).format('D MMM YYYY')} (${age(p.dateOfBirth)})`}
            </Field>
            <Field label="Sex">{p.sex === 'M' ? 'Male' : p.sex === 'F' ? 'Female' : ''}</Field>
            <Field label="Omang / passport">{p.omang ?? p.passportNo}</Field>
            <Field label="Phone">{p.phone}</Field>
            <Field label="Email">{p.email}</Field>
            <Field label="Address">{p.address}</Field>
          </SimpleGrid>
        </Paper>
      ) : (
        <Paper withBorder p="md" radius="md" bg="orange.0">
          <Text size="sm">
            Scanned paper form{r.patientNameHint ? ` for ${r.patientNameHint}` : ''}. Patient
            details will be captured from the form by the lab.
          </Text>
          {r.note && (
            <Text size="sm" mt={4}>
              Doctor’s note: {r.note}
            </Text>
          )}
        </Paper>
      )}

      {r.billing?.type && (
        <Paper withBorder p="md" radius="md">
          <Title order={5} mb="xs">
            Billing
          </Title>
          {r.billing.type === 'cash' ? (
            <Text size="sm">Cash / self-paying</Text>
          ) : (
            <SimpleGrid cols={{ base: 2, sm: 4 }}>
              <Field label="Medical aid">
                {r.billing.medicalAidName ?? r.billing.medicalAidCode}
              </Field>
              <Field label="Member number">{r.billing.memberNo}</Field>
              <Field label="Main member">{r.billing.mainMemberName}</Field>
              <Field label="Dependant code">{r.billing.dependantCode}</Field>
            </SimpleGrid>
          )}
        </Paper>
      )}

      {r.tests.length > 0 && (
        <Paper withBorder p="md" radius="md">
          <Title order={5} mb="xs">
            Tests requested
          </Title>
          <Group gap="xs">
            {r.tests.map((t) => (
              <Badge key={t.testId} variant="light" size="lg">
                {t.name}
              </Badge>
            ))}
          </Group>
          {r.icd10Codes.length > 0 && (
            <Stack gap={2} mt="sm">
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                Diagnosis (ICD-10)
              </Text>
              {r.icd10Codes.map((c) => (
                <Text key={c.code} size="sm">
                  <Text span fw={600}>
                    {c.code}
                  </Text>{' '}
                  {c.description}
                </Text>
              ))}
            </Stack>
          )}
          {r.clinicalNotes && (
            <Stack gap={2} mt="sm">
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                Clinical notes
              </Text>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {r.clinicalNotes}
              </Text>
            </Stack>
          )}
        </Paper>
      )}
    </Stack>
  );
}

export function StatusTimeline({ history }: { history: NonNullable<RequestRow['statusHistory']> }) {
  return (
    <Timeline active={history.length - 1} bulletSize={14} lineWidth={2} color="teal">
      {history.map((h, i) => (
        <Timeline.Item
          key={i}
          title={
            <Text size="sm" fw={500}>
              {REQUEST_STATUS_LABELS[h.status]}
            </Text>
          }
        >
          <Text size="xs" c="dimmed">
            {dayjs(h.at).format('D MMM YYYY HH:mm')}
            {typeof h.by === 'object' && h.by ? ` · ${h.by.name}` : ''}
          </Text>
          {h.note && <Text size="xs">{h.note}</Text>}
        </Timeline.Item>
      ))}
    </Timeline>
  );
}
