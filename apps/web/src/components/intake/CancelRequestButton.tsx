import { Alert, Button, Group, Modal, Stack, Textarea } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import { applyApiError } from '../formError';

export function CancelRequestButton({
  requestId,
  requestNo,
}: {
  requestId: string;
  requestNo: string;
}) {
  const qc = useQueryClient();
  const [opened, { open, close }] = useDisclosure(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cancel = useMutation({
    mutationFn: () => api(`/requests/${requestId}/cancel`, { method: 'POST', json: { reason } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['requests'] });
      notifications.show({
        color: 'gray',
        message: `${requestNo} cancelled. The doctor has been told.`,
      });
      close();
    },
    onError: (err) => setError(applyApiError(err)),
  });
  return (
    <>
      <Button
        variant="subtle"
        color="red"
        size="xs"
        leftSection={<IconX size={14} />}
        onClick={open}
      >
        Cancel request
      </Button>
      <Modal opened={opened} onClose={close} title={`Cancel ${requestNo}?`}>
        <Stack>
          {error && <Alert color="red">{error}</Alert>}
          <Textarea
            label="Reason"
            description="Sent to the requesting doctor"
            autosize
            minRows={2}
            value={reason}
            onChange={(e) => setReason(e.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Keep request
            </Button>
            <Button
              color="red"
              disabled={reason.trim().length < 3}
              loading={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              Cancel request
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
