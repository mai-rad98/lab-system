import {
  Alert,
  Group,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconForms, IconScan } from '@tabler/icons-react';
import { useState } from 'react';
import { useCatalogue, useDoctorMe } from '../../api/doctor';
import { applyApiError } from '../../components/formError';
import { ElectronicRequestForm } from './ElectronicRequestForm';
import { ScanUploadForm } from './ScanUploadForm';

export function NewRequestPage() {
  const { data: me, error } = useDoctorMe();
  const labs = (me?.labs ?? []).filter((l) => l.acceptingRequests);
  const [chosen, setChosen] = useState<string | null>(null);
  const labId = chosen ?? (labs.length === 1 ? labs[0]!.labId : null);
  const [mode, setMode] = useState<'form' | 'scan'>('form');
  const { data: catalogue, error: catError } = useCatalogue(mode === 'form' ? labId : null);

  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (!me) return <Skeleton h={300} />;

  return (
    <Stack maw={1100}>
      <div>
        <Title order={2}>New test request</Title>
        <Text c="dimmed" size="sm">
          Fill in the form, or upload a scan of your paper request form.
        </Text>
      </div>
      {labs.length === 0 && (
        <Alert color="yellow">
          You are not linked to any lab that is accepting requests. Ask the lab to register you.
        </Alert>
      )}
      {labs.length > 0 && (
        <Group align="flex-end">
          <Select
            label="Laboratory"
            data={labs.map((l) => ({ value: l.labId, label: l.name }))}
            value={labId}
            onChange={setChosen}
            placeholder="Choose the lab"
            w={300}
            allowDeselect={false}
          />
          <SegmentedControl
            value={mode}
            onChange={(v) => setMode(v as 'form' | 'scan')}
            data={[
              {
                value: 'form',
                label: (
                  <Group gap={6} wrap="nowrap">
                    <IconForms size={16} /> Fill in form
                  </Group>
                ),
              },
              {
                value: 'scan',
                label: (
                  <Group gap={6} wrap="nowrap">
                    <IconScan size={16} /> Upload scanned form
                  </Group>
                ),
              },
            ]}
          />
        </Group>
      )}
      {labId && mode === 'scan' && <ScanUploadForm key={labId} labId={labId} />}
      {labId && mode === 'form' && catError && <Alert color="red">{applyApiError(catError)}</Alert>}
      {labId && mode === 'form' && !catalogue && !catError && <Skeleton h={400} />}
      {labId &&
        mode === 'form' &&
        catalogue &&
        (catalogue.tests.length ? (
          <ElectronicRequestForm key={labId} labId={labId} catalogue={catalogue} />
        ) : (
          <Alert color="yellow">
            This lab has not set up its test catalogue yet. You can upload a scanned form instead.
          </Alert>
        ))}
    </Stack>
  );
}
