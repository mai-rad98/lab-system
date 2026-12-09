import { MultiSelect } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';

interface Icd {
  code: string;
  description: string;
}

/** Search the ICD-10 list by code or words; keeps labels for already-chosen codes. */
export function Icd10Picker({
  value,
  onChange,
  error,
  required,
  initialLabels,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
  required?: boolean;
  /** Descriptions for codes already chosen (e.g. when editing a request). */
  initialLabels?: Icd[];
}) {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 250);
  const [known, setKnown] = useState<Map<string, string>>(
    () => new Map((initialLabels ?? []).map((i) => [i.code, i.description])),
  );
  const { data } = useQuery({
    queryKey: ['icd10', debounced],
    queryFn: () =>
      api<{ items: Icd[] }>(`/reference/icd10?limit=25&q=${encodeURIComponent(debounced)}`).then(
        (r) => r.items,
      ),
    enabled: debounced.length >= 1,
    staleTime: 10 * 60_000,
  });
  useEffect(() => {
    if (data?.length)
      setKnown((prev) => new Map([...prev, ...data.map((i) => [i.code, i.description] as const)]));
  }, [data]);
  const options = useMemo(() => {
    const codes = new Set([...value, ...(data ?? []).map((i) => i.code)]);
    return [...codes].map((code) => ({
      value: code,
      label: known.get(code) ? `${code} – ${known.get(code)}` : code,
    }));
  }, [value, data, known]);

  return (
    <MultiSelect
      label="Diagnosis (ICD-10)"
      description="Why the tests are needed. Required by most medical aids. Search by code or words, e.g. “hypertension”."
      placeholder={value.length ? '' : 'Search ICD-10…'}
      withAsterisk={required}
      searchable
      searchValue={search}
      onSearchChange={setSearch}
      data={options}
      value={value}
      onChange={onChange}
      filter={({ options }) => options}
      nothingFoundMessage={debounced ? 'No matching code' : 'Type to search'}
      hidePickedOptions
      maxValues={12}
      error={error}
    />
  );
}
