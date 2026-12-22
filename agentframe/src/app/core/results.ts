/** Mirrors the backend AppResult: success with a value, or failure with validation errors. */
export interface ValidationError {
  field: string;
  message: string;
}

export type AppResult<T> =
  | { ok: true; value: T; messages: string[] }
  | { ok: false; errors: ValidationError[]; messages: string[] };

export function ok<T>(value: T, messages: string[] = []): AppResult<T> {
  return { ok: true, value, messages };
}

export function fail<T = never>(errors: ValidationError[], messages: string[] = []): AppResult<T> {
  return { ok: false, errors, messages };
}

export function failWith<T = never>(field: string, message: string): AppResult<T> {
  return fail([{ field, message }], [message]);
}
