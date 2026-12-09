import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Chip,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconClipboardCheck } from '@tabler/icons-react';
import {
  QUALITY_CHECK_LABELS,
  QUALITY_CHECKS,
  type QualityCheck,
  type ReceptionInput,
} from '@lab/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { api } from '../../api/client';
import type { LabRequestDetail } from '../../api/requests';
import { applyApiError } from '../formError';

interface Decision {
  labelOk: boolean;
  checks: QualityCheck[];
  decision: 'accepted' | 'rejected' | null;
  reason: string;
}

const describe = (checks: QualityCheck[], labelOk: boolean) =>
  [!labelOk && 'Label does not match the request', ...checks.map((c) => QUALITY_CHECK_LABELS[c])]
    .filter(Boolean)
    .join('; ');

/** Reception: check each sample's label and quality, then accept or reject it. */
export function ReceptionPanel({ detail }: { detail: LabRequestDetail }) {
  const qc = useQueryClient();
  const pending = detail.samples.filter((s) => s.status === 'collected');
  const [state, setState] = useState<Record<string, Decision>>(() =>
    Object.fromEntries(
      pending.map((s) => [s._id, { labelOk: false, checks: [], decision: null, reason: '' }]),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const update = (id: string, patch: Partial<Decision>) =>
    setState((prev) => {
      const next = { ...prev[id]!, ...patch };
      // Suggest a reason from the problems found when rejecting
      if (
        next.decision === 'rejected' &&
        !next.reason &&
        (patch.decision || patch.checks || patch.labelOk !== undefined)
      )
        next.reason = describe(next.checks, next.labelOk);
      return { ...prev, [id]: next };
    });

  const receive = useMutation({
    mutationFn: (body: ReceptionInput) =>
      api<{ request: { status: string } }>(`/requests/${detail.request._id}/receive`, {
        method: 'POST',
        json: body,
      }),
    onSuccess: ({ request }) => {
      void qc.invalidateQueries({ queryKey: ['requests'] });
      void qc.invalidateQueries({ queryKey: ['samples'] });
      notifications.show(
        request.status === 'RECEIVED'
          ? {
              color: 'teal',
              title: 'Samples received',
              message: `${detail.request.requestNo} is ready for processing.`,
            }
          : {
              color: 'orange',
              title: 'Sample rejected',
              message: 'The doctor has been notified that a new sample is needed.',
            },
      );
    },
    onError: (err) => setError(applyApiError(err)),
  });

  const undecided = pending.filter((s) => !state[s._id]?.decision).length;
  const submit = () => {
    setError(null);
    const bad = pending.find((s) => {
      const d = state[s._id]!;
      return (
        (d.decision === 'accepted' && !d.labelOk) || (d.decision === 'rejected' && !d.reason.trim())
      );
    });
    if (bad) {
      setError(
        state[bad._id]!.decision === 'accepted'
          ? `${bad.sampleId}: confirm the label matches before accepting.`
          : `${bad.sampleId}: give the reason for rejecting.`,
      );
      return;
    }
    receive.mutate({
      samples: pending.map((s) => {
        const d = state[s._id]!;
        return {
          sampleId: s._id,
          labelOk: d.labelOk,
          checks: d.checks,
          decision: d.decision!,
          reason: d.decision === 'rejected' ? d.reason.trim() : undefined,
        };
      }),
    });
  };

  return (
    <Paper withBorder p="lg" radius="md">
      <Stack>
        <Group gap="xs">
          <IconClipboardCheck size={20} />
          <Title order={4}>Sample reception</Title>
        </Group>
        <Text size="sm" c="dimmed">
          Check that each label matches the request and that the sample is fit for testing. A
          rejected sample is reported to the doctor with your reason.
        </Text>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        {pending.map((s) => {
          const d = state[s._id]!;
          return (
            <Paper
              key={s._id}
              withBorder
              p="sm"
              radius="sm"
              bg={
                d.decision === 'accepted'
                  ? 'teal.0'
                  : d.decision === 'rejected'
                    ? 'red.0'
                    : undefined
              }
            >
              <Stack gap="xs">
                <Group justify="space-between">
                  <Group gap="xs">
                    <Text ff="monospace" fw={700}>
                      {s.sampleId}
                    </Text>
                    <Text size="sm">
                      {s.name} · {s.volume} {s.volumeUnit}
                      {s.container ? ` · ${s.container}` : ''}
                    </Text>
                    {s.tests.map((t) => (
                      <Badge key={t.testId} size="sm" variant="light">
                        {t.code}
                      </Badge>
                    ))}
                  </Group>
                  <Text size="xs" c="dimmed">
                    Collected {dayjs(s.collectedAt).format('D MMM HH:mm')}
                  </Text>
                </Group>
                <Checkbox
                  label="Label matches the request (patient name, sample ID)"
                  checked={d.labelOk}
                  onChange={(e) => update(s._id, { labelOk: e.currentTarget.checked })}
                />
                <Chip.Group
                  multiple
                  value={d.checks}
                  onChange={(v) => update(s._id, { checks: v as QualityCheck[] })}
                >
                  <Group gap={6}>
                    {QUALITY_CHECKS.map((c) => (
                      <Chip key={c} value={c} size="xs" color="orange" variant="outline">
                        {QUALITY_CHECK_LABELS[c]}
                      </Chip>
                    ))}
                  </Group>
                </Chip.Group>
                <Group align="flex-start">
                  <SegmentedControl
                    value={d.decision ?? ''}
                    onChange={(v) => update(s._id, { decision: v as Decision['decision'] })}
                    data={[
                      { value: 'accepted', label: 'Accept' },
                      { value: 'rejected', label: 'Reject' },
                    ]}
                    color={d.decision === 'rejected' ? 'red' : 'teal'}
                  />
                  {d.decision === 'rejected' && (
                    <Textarea
                      placeholder="Reason for rejection (sent to the doctor)"
                      autosize
                      minRows={1}
                      style={{ flex: 1 }}
                      value={d.reason}
                      onChange={(e) => update(s._id, { reason: e.currentTarget.value })}
                      error={!d.reason.trim() ? 'Required' : undefined}
                    />
                  )}
                </Group>
              </Stack>
            </Paper>
          );
        })}
        <Group justify="flex-end">
          <Text size="sm" c="dimmed">
            {undecided ? `${undecided} sample${undecided === 1 ? '' : 's'} still to check` : ''}
          </Text>
          <Button
            color="teal"
            disabled={undecided > 0}
            loading={receive.isPending}
            onClick={submit}
          >
            Save reception
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
