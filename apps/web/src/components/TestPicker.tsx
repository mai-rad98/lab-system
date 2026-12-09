import { Badge, Checkbox, Group, Paper, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import type { Catalogue } from '../api/doctor';

/** Tests from one lab, grouped by department, with search and checkboxes. */
export function TestPicker({
  catalogue,
  value,
  onChange,
  error,
}: {
  catalogue: Catalogue;
  value: string[];
  onChange: (ids: string[]) => void;
  error?: string;
}) {
  const [q, setQ] = useState('');
  const selected = new Set(value);
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return catalogue.departments
      .map((d) => ({
        dept: d,
        tests: catalogue.tests.filter(
          (t) =>
            t.departmentId === d._id &&
            (!needle ||
              t.name.toLowerCase().includes(needle) ||
              t.code.toLowerCase().includes(needle)),
        ),
      }))
      .filter((g) => g.tests.length);
  }, [catalogue, q]);
  const toggle = (id: string) =>
    onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  const chosen = catalogue.tests.filter((t) => selected.has(t._id));

  return (
    <Stack gap={6}>
      <Group justify="space-between">
        <Text size="sm" fw={500}>
          Tests{' '}
          <Text span c="red">
            *
          </Text>
        </Text>
        <Text size="xs" c="dimmed">
          {value.length} selected
        </Text>
      </Group>
      {chosen.length > 0 && (
        <Group gap={4}>
          {chosen.map((t) => (
            <Badge
              key={t._id}
              variant="light"
              style={{ cursor: 'pointer' }}
              onClick={() => toggle(t._id)}
              rightSection="×"
            >
              {t.name}
            </Badge>
          ))}
        </Group>
      )}
      <TextInput
        placeholder="Search tests"
        leftSection={<IconSearch size={16} />}
        value={q}
        onChange={(e) => setQ(e.currentTarget.value)}
      />
      <Paper
        withBorder
        radius="md"
        style={{ borderColor: error ? 'var(--mantine-color-red-6)' : undefined }}
      >
        <ScrollArea.Autosize mah={320}>
          <Stack gap={0} p="xs">
            {groups.map((g) => (
              <div key={g.dept._id}>
                <Text size="xs" fw={700} c="dimmed" tt="uppercase" mt="xs" mb={4}>
                  {g.dept.name}
                </Text>
                {g.tests.map((t) => (
                  <Checkbox
                    key={t._id}
                    py={4}
                    checked={selected.has(t._id)}
                    onChange={() => toggle(t._id)}
                    color="teal"
                    label={
                      <Group gap={6}>
                        <Text size="sm">{t.name}</Text>
                        <Text size="xs" c="dimmed">
                          {t.sampleType}
                          {t.container ? ` · ${t.container}` : ''} · ~{t.turnaroundHours}h
                        </Text>
                      </Group>
                    }
                    description={t.description}
                  />
                ))}
              </div>
            ))}
            {groups.length === 0 && (
              <Text size="sm" c="dimmed" p="sm">
                No tests match.
              </Text>
            )}
          </Stack>
        </ScrollArea.Autosize>
      </Paper>
      {error && (
        <Text c="red" size="xs">
          {error}
        </Text>
      )}
    </Stack>
  );
}
