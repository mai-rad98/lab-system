import { Center, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { IconTestPipe2 } from '@tabler/icons-react';
import type { ReactNode } from 'react';

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <Center mih="100vh" bg="gray.0" p="md">
      <Stack w="100%" maw={420}>
        <Group justify="center" gap="xs">
          <IconTestPipe2 size={28} color="var(--mantine-color-teal-7)" />
          <Text fw={700} size="lg">
            Lab System
          </Text>
        </Group>
        <Paper withBorder shadow="sm" p="xl" radius="md">
          <Title order={3} mb={4}>
            {title}
          </Title>
          {subtitle && (
            <Text c="dimmed" size="sm" mb="md">
              {subtitle}
            </Text>
          )}
          {children}
        </Paper>
      </Stack>
    </Center>
  );
}
