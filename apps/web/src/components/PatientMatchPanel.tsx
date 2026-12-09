import { Alert, Badge, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconLink, IconUserPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { fullName, type PatientRecord } from '../api/requests';
import type { RequestFormFill, RequestFormIn } from './RequestForm';

const MATCH_LABEL = {
  omang: 'Same Omang',
  name_dob: 'Same surname + birth date',
  phone: 'Same phone',
};

/** Turns a stored patient into form values (and optionally their medical aid). */
export function patientToFill(p: PatientRecord, withBilling: boolean): RequestFormFill {
  const fill: RequestFormFill = {
    patient: {
      firstName: p.firstName,
      lastName: p.lastName,
      dateOfBirth: p.dateOfBirth,
      sex: p.sex,
      omang: p.omang ?? '',
      passportNo: p.passportNo ?? '',
      phone: p.phone,
      email: p.email ?? '',
      address: p.address ?? '',
    } as RequestFormIn['patient'],
  };
  if (withBilling && p.medicalAid?.medicalAidId)
    Object.assign(fill, {
      billingType: 'medical_aid',
      medicalAidId: p.medicalAid.medicalAidId,
      memberNo: p.medicalAid.memberNo ?? '',
      mainMemberName: p.medicalAid.mainMemberName ?? '',
      dependantCode: p.medicalAid.dependantCode ?? '',
    });
  return fill;
}

/**
 * Looks for existing patients as the admin types (Omang, surname + date of birth, phone) and lets
 * them link one, so a patient's history stays on a single record.
 */
export function PatientMatchPanel({
  patient,
  fill,
  selected,
  onSelect,
  fillBilling,
}: {
  patient: Partial<RequestFormIn['patient']>;
  fill: (v: RequestFormFill) => void;
  selected: PatientRecord | null;
  onSelect: (p: PatientRecord | null) => void;
  fillBilling: boolean;
}) {
  const [key] = useDebouncedValue(
    {
      omang: /^\d{9}$/.test(patient.omang ?? '') ? patient.omang : undefined,
      lastName: (patient.lastName ?? '').trim().length >= 2 ? patient.lastName!.trim() : undefined,
      dateOfBirth: patient.dateOfBirth || undefined,
      phone: (patient.phone ?? '').replace(/\D/g, '').length >= 8 ? patient.phone : undefined,
    },
    400,
  );
  const params = new URLSearchParams(
    Object.entries(key).filter((e): e is [string, string] => !!e[1]),
  );
  const { data } = useQuery({
    queryKey: ['patients', 'match', params.toString()],
    queryFn: () =>
      api<{ items: PatientRecord[] }>(`/patients/match?${params}`).then((r) => r.items),
    enabled: !selected && [...params.keys()].length > 0,
  });

  if (selected)
    return (
      <Alert color="teal" variant="light" mt="md" icon={<IconLink size={18} />}>
        <Group justify="space-between" wrap="nowrap">
          <div>
            <Text size="sm" fw={600}>
              Linked to existing patient {selected.patientNo}: {fullName(selected)}
            </Text>
            <Text size="xs">
              Changes made above will update this patient’s record when you capture the request.
            </Text>
          </div>
          <Button size="xs" variant="subtle" onClick={() => onSelect(null)}>
            Unlink
          </Button>
        </Group>
      </Alert>
    );

  const candidates = data ?? [];
  return (
    <Stack gap="xs" mt="md">
      {candidates.length > 0 ? (
        <>
          <Text size="sm" fw={600}>
            Possible existing patient{candidates.length > 1 ? 's' : ''}
          </Text>
          {candidates.map((p) => (
            <Paper key={p._id} withBorder p="sm" radius="sm" bg="yellow.0">
              <Group justify="space-between" wrap="nowrap">
                <div>
                  <Group gap={6}>
                    <Text size="sm" fw={600}>
                      {fullName(p)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {p.patientNo}
                    </Text>
                    {p.matchedOn?.map((m) => (
                      <Badge
                        key={m}
                        size="xs"
                        color={m === 'omang' ? 'red' : 'yellow'}
                        variant="light"
                      >
                        {MATCH_LABEL[m]}
                      </Badge>
                    ))}
                  </Group>
                  <Text size="xs" c="dimmed">
                    Born {dayjs(p.dateOfBirth).format('D MMM YYYY')} ·{' '}
                    {p.sex === 'F' ? 'Female' : 'Male'}
                    {p.omang ? ` · Omang ${p.omang}` : ''} · {p.phone}
                    {p.medicalAid?.medicalAidCode
                      ? ` · ${p.medicalAid.medicalAidCode} ${p.medicalAid.memberNo ?? ''}`
                      : ''}
                  </Text>
                </div>
                <Button
                  size="xs"
                  leftSection={<IconLink size={14} />}
                  onClick={() => {
                    onSelect(p);
                    fill(patientToFill(p, fillBilling));
                  }}
                >
                  Use this patient
                </Button>
              </Group>
            </Paper>
          ))}
        </>
      ) : (
        <Group gap={6}>
          <IconUserPlus size={16} color="var(--mantine-color-dimmed)" />
          <Text size="xs" c="dimmed">
            {[...params.keys()].length
              ? 'No existing patient matches. A new patient record will be created.'
              : 'Enter the Omang, surname and date of birth, or phone to look for an existing patient.'}
          </Text>
        </Group>
      )}
    </Stack>
  );
}
