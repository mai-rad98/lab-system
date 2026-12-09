import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import type { Catalogue } from '../../api/doctor';
import { RequestForm } from '../../components/RequestForm';

export function ElectronicRequestForm({
  labId,
  catalogue,
}: {
  labId: string;
  catalogue: Catalogue;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <RequestForm
      catalogue={catalogue}
      submitLabel="Send request"
      onSubmit={async (payload) => {
        const { request } = await api<{ request: { _id: string; requestNo: string } }>(
          '/doctor/requests',
          { method: 'POST', json: { ...payload, labId } },
        );
        void qc.invalidateQueries({ queryKey: ['doctor', 'requests'] });
        notifications.show({
          color: 'teal',
          title: 'Request sent',
          message: `${request.requestNo} is with the lab.`,
        });
        navigate(`/doctor/requests/${request._id}`);
      }}
    />
  );
}
