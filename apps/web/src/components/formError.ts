import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '../api/client';

/** Maps API validation details onto form fields; returns a message for anything left over. */
export function applyApiError<T extends FieldValues>(
  err: unknown,
  setError?: UseFormSetError<T>,
): string {
  if (err instanceof ApiError) {
    if (setError && err.details?.length) {
      for (const d of err.details) if (d.path) setError(d.path as Path<T>, { message: d.message });
    }
    return err.message;
  }
  return 'Could not reach the server. Check your connection and try again.';
}
