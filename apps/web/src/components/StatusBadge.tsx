import { Badge } from '@mantine/core';
import { REQUEST_STATUS_LABELS, type RequestStatus } from '@lab/shared';

const COLORS: Record<RequestStatus, string> = {
  SUBMITTED: 'blue',
  PENDING_CAPTURE: 'orange',
  CAPTURED: 'cyan',
  COLLECTED: 'cyan',
  RECEIVED: 'indigo',
  REJECTED: 'red',
  IN_PROGRESS: 'violet',
  RESULTED: 'grape',
  VERIFIED: 'teal',
  REPORTED: 'green',
  CANCELLED: 'gray',
};

export function StatusBadge({
  status,
  size = 'sm',
}: {
  status: RequestStatus;
  size?: 'xs' | 'sm' | 'md';
}) {
  return (
    <Badge color={COLORS[status]} variant="light" size={size}>
      {REQUEST_STATUS_LABELS[status]}
    </Badge>
  );
}

export function UrgencyBadge({ urgency }: { urgency: 'routine' | 'urgent' }) {
  return urgency === 'urgent' ? (
    <Badge color="red" variant="filled" size="sm">
      Urgent
    </Badge>
  ) : null;
}
