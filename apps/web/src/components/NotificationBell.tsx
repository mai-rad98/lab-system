import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  Indicator,
  Popover,
  ScrollArea,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { notifications as toast } from '@mantine/notifications';
import { IconBell } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { io } from 'socket.io-client';
import { api, refreshSession, tokenStore } from '../api/client';

dayjs.extend(relativeTime);

interface Notification {
  _id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  readAt: string | null;
  createdAt: string;
}

/** Keeps a Socket.IO connection open while logged in; new notifications refresh the bell and show a toast. */
function useLiveNotifications() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    const socket = io({
      path: '/socket.io',
      auth: (cb) => cb({ token: tokenStore.get() }),
      reconnectionDelayMax: 10_000,
    });
    socket.on('connect_error', async (err) => {
      // Access tokens are short-lived: refresh and let socket.io retry with the new one.
      if (err.message === 'unauthorized') await refreshSession();
    });
    socket.on('notification', (n: Notification) => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      if (n.type.startsWith('request.')) void qc.invalidateQueries({ queryKey: ['requests'] });
      toast.show({
        title: n.title,
        message: n.body,
        color: n.title.startsWith('URGENT') ? 'red' : 'teal',
        autoClose: 8000,
        onClick: () => n.link && navigate(n.link),
        style: { cursor: n.link ? 'pointer' : undefined },
      });
    });
    return () => {
      socket.disconnect();
    };
  }, [qc, navigate]);
}

export function NotificationBell() {
  useLiveNotifications();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ items: Notification[]; unread: number }>('/notifications?limit=20'),
    refetchInterval: 120_000, // fallback if the socket drops
  });
  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unread = data?.unread ?? 0;
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      width={360}
      shadow="md"
      withinPortal
    >
      <Popover.Target>
        <Indicator
          label={unread > 9 ? '9+' : unread}
          size={16}
          color="red"
          disabled={!unread}
          offset={4}
        >
          <ActionIcon
            variant="subtle"
            color="gray"
            size="lg"
            onClick={() => setOpened((o) => !o)}
            aria-label={`Notifications (${unread} unread)`}
          >
            <IconBell size={20} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p={0}>
        <Group justify="space-between" px="sm" py="xs">
          <Text fw={600} size="sm">
            Notifications
          </Text>
          {unread > 0 && (
            <Button size="compact-xs" variant="subtle" onClick={() => markAll.mutate()}>
              Mark all read
            </Button>
          )}
        </Group>
        <Divider />
        <ScrollArea.Autosize mah={420}>
          <Stack gap={0}>
            {data?.items.map((n) => (
              <UnstyledButton
                key={n._id}
                px="sm"
                py="xs"
                style={{
                  borderBottom: '1px solid var(--mantine-color-gray-2)',
                  background: n.readAt ? undefined : 'var(--mantine-color-teal-0)',
                }}
                onClick={() => {
                  if (!n.readAt) markRead.mutate(n._id);
                  setOpened(false);
                  if (n.link) navigate(n.link);
                }}
              >
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Text
                    size="sm"
                    fw={n.readAt ? 400 : 600}
                    c={n.title.startsWith('URGENT') ? 'red' : undefined}
                  >
                    {n.title}
                  </Text>
                  {!n.readAt && (
                    <Badge size="xs" color="teal" circle>
                      {' '}
                    </Badge>
                  )}
                </Group>
                {n.body && (
                  <Text size="xs" c="dimmed">
                    {n.body}
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  {dayjs(n.createdAt).fromNow()}
                </Text>
              </UnstyledButton>
            ))}
            {data?.items.length === 0 && (
              <Text size="sm" c="dimmed" p="md" ta="center">
                No notifications yet
              </Text>
            )}
          </Stack>
        </ScrollArea.Autosize>
      </Popover.Dropdown>
    </Popover>
  );
}
