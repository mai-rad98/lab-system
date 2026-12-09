import { Alert, Button, Center, Group, Image, Loader, Paper, Text } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { apiBlob } from '../api/client';
import { applyApiError } from './formError';

/** Shows a protected PDF or image (fetched with the user's token, never a public URL). */
export function FileViewer({
  fileId,
  mimeType,
  name,
  height = 640,
}: {
  fileId: string;
  mimeType: string;
  name: string;
  height?: number;
}) {
  const {
    data: blob,
    error,
    isLoading,
  } = useQuery({
    queryKey: ['file', fileId],
    queryFn: () => apiBlob(`/files/${fileId}`),
    staleTime: Infinity,
    gcTime: 60_000,
  });
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  if (error) return <Alert color="red">{applyApiError(error)}</Alert>;
  if (isLoading || !url)
    return (
      <Center h={200}>
        <Loader color="teal" />
      </Center>
    );
  return (
    <Paper withBorder radius="md" p={4}>
      <Group justify="space-between" px="xs" py={4}>
        <Text size="sm" c="dimmed" truncate>
          {name}
        </Text>
        <Button
          component="a"
          href={url}
          target="_blank"
          rel="noreferrer"
          size="compact-xs"
          variant="subtle"
          rightSection={<IconExternalLink size={12} />}
        >
          Open in new tab
        </Button>
      </Group>
      {mimeType === 'application/pdf' ? (
        <iframe
          src={url}
          title={name}
          style={{ width: '100%', height, border: 0, borderRadius: 6 }}
        />
      ) : (
        <Image src={url} alt={name} fit="contain" mah={height} />
      )}
    </Paper>
  );
}
