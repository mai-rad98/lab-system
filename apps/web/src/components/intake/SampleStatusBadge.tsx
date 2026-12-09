import { Badge } from '@mantine/core';
import type { SampleStatus } from '@lab/shared';

const LOOK: Record<SampleStatus, { color: string; label: string }> = {
  collected: { color: 'blue', label: 'Awaiting reception' },
  accepted: { color: 'teal', label: 'Accepted' },
  rejected: { color: 'red', label: 'Rejected' },
};

export function SampleStatusBadge({ status }: { status: SampleStatus }) {
  const l = LOOK[status];
  return (
    <Badge color={l.color} variant="light" size="sm">
      {l.label}
    </Badge>
  );
}
