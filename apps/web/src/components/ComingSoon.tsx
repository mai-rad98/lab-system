import { Badge, Paper, Stack, Text, Title } from '@mantine/core';
import { IconTools } from '@tabler/icons-react';

export function ComingSoon({ title, phase }: { title: string; phase?: number }) {
  return (
    <Stack>
      <Title order={2}>{title}</Title>
      <Paper withBorder p="xl" radius="md">
        <Stack align="center" gap="xs">
          <IconTools size={36} color="var(--mantine-color-gray-5)" />
          <Text fw={500}>This section is not built yet.</Text>
          {phase && (
            <Badge variant="light" color="teal">
              Planned for phase {phase}
            </Badge>
          )}
          <Text size="sm" c="dimmed">
            See docs/PROGRESS.md for the build plan.
          </Text>
        </Stack>
      </Paper>
    </Stack>
  );
}
