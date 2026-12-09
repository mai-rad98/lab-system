import { MultiSelect } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import type { Tariff } from '../api/hooks';

/** Multi-select over the global tariff list with server-side search. */
export function TariffPicker({
  value,
  onChange,
  error,
  initialTariffs = [],
}: {
  value: string[];
  onChange: (codes: string[]) => void;
  error?: string;
  initialTariffs?: Tariff[];
}) {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 250);
  const [known, setKnown] = useState<Map<string, Tariff>>(
    () => new Map(initialTariffs.map((t) => [t.code, t])),
  );

  const { data } = useQuery({
    queryKey: ['tariffs', debounced],
    queryFn: () =>
      api<{ items: Tariff[] }>(
        `/reference/tariffs?limit=30&q=${encodeURIComponent(debounced)}`,
      ).then((r) => r.items),
    enabled: debounced.length > 0,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (data?.length)
      setKnown((prev) => new Map([...prev, ...data.map((t) => [t.code, t] as const)]));
  }, [data]);

  const options = useMemo(() => {
    const codes = new Set([...value, ...(data ?? []).map((t) => t.code)]);
    return [...codes].map((code) => {
      const t = known.get(code);
      return {
        value: code,
        label: t ? `${code} – ${t.description} (BWP ${t.basePrice.toFixed(2)})` : code,
      };
    });
  }, [value, data, known]);

  return (
    <MultiSelect
      label="Tariff codes"
      description="Billing codes for this test. Search by code or description."
      placeholder={value.length ? '' : 'Search tariffs…'}
      withAsterisk
      searchable
      searchValue={search}
      onSearchChange={setSearch}
      data={options}
      value={value}
      onChange={onChange}
      filter={({ options }) => options}
      nothingFoundMessage={debounced ? 'No matching tariff' : 'Type to search'}
      error={error}
      hidePickedOptions
    />
  );
}

export function tariffTotal(codes: string[], known: Tariff[]): number {
  return codes.reduce((sum, c) => sum + (known.find((t) => t.code === c)?.basePrice ?? 0), 0);
}
