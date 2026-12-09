import {
  Alert,
  Button,
  FileInput,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconUpload } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../../api/client';

const MAX_MB = 10;

/** Upload a scanned or photographed paper request form; the lab types it in. */
export function ScanUploadForm({ labId }: { labId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [patientName, setPatientName] = useState('');
  const [urgency, setUrgency] = useState('routine');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const tooBig = !!file && file.size > MAX_MB * 1024 * 1024;

  const upload = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.append('labId', labId);
      if (patientName.trim()) body.append('patientName', patientName.trim());
      body.append('urgency', urgency);
      if (note.trim()) body.append('note', note.trim());
      body.append('file', file!);
      return api<{ request: { _id: string; requestNo: string } }>('/doctor/requests/scan', {
        method: 'POST',
        body,
      });
    },
    onSuccess: ({ request }) => {
      void qc.invalidateQueries({ queryKey: ['doctor', 'requests'] });
      notifications.show({
        color: 'teal',
        title: 'Form uploaded',
        message: `${request.requestNo} is with the lab.`,
      });
      navigate(`/doctor/requests/${request._id}`);
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : 'Upload failed. Check your connection.'),
  });

  return (
    <Paper withBorder p="lg" radius="md">
      <Stack>
        <Text size="sm" c="dimmed">
          Scan or photograph your completed paper request form. Make sure the patient details,
          tests, ICD-10 code and your signature are readable.
        </Text>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <FileInput
          label="Request form"
          description={`PDF, JPEG or PNG, up to ${MAX_MB} MB`}
          placeholder="Choose file"
          accept="application/pdf,image/jpeg,image/png"
          leftSection={<IconUpload size={16} />}
          value={file}
          onChange={setFile}
          clearable
          withAsterisk
          error={tooBig ? `The file is larger than ${MAX_MB} MB` : undefined}
        />
        <TextInput
          label="Patient name"
          description="Optional: helps the lab find the form quickly"
          value={patientName}
          onChange={(e) => setPatientName(e.currentTarget.value)}
          maxLength={120}
        />
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Urgency
          </Text>
          <SegmentedControl
            data={[
              { value: 'routine', label: 'Routine' },
              { value: 'urgent', label: 'Urgent' },
            ]}
            value={urgency}
            onChange={setUrgency}
            color={urgency === 'urgent' ? 'red' : undefined}
            w={240}
          />
        </Stack>
        <Textarea
          label="Note to the lab"
          autosize
          minRows={2}
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
          maxLength={1000}
        />
        <Group justify="flex-end">
          <Button
            color="teal"
            size="md"
            leftSection={<IconUpload size={16} />}
            disabled={!file || tooBig}
            loading={upload.isPending}
            onClick={() => {
              setError(null);
              upload.mutate();
            }}
          >
            Upload and send
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
