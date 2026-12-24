import type { FieldFilters } from './types.js';

export function serializeFilters(filters: Record<string, FieldFilters | undefined>): Record<string, string> {
  const params: Record<string, string> = {};

  for (const [field, operators] of Object.entries(filters)) {
    for (const [op, value] of Object.entries(operators ?? {})) {
      if (value === null || value === undefined) continue;

      const paramKey = `${field}.${op}`;

      if (Array.isArray(value)) {
        params[paramKey] = value.join(',');
      } else {
        params[paramKey] = String(value);
      }
    }
  }

  return params;
}
