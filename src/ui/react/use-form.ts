import { useMemo } from 'react';
import { FormController } from '../form-controller.js';
import type { FieldDef, FormConfig } from '../types.js';
import { useController } from './adapter.js';

/** The state of a form, for one you draw yourself. */
export function useFlashForm<T = any>(config: FormConfig<T>) {
  const form = useController(() => new FormController<T>(config), config);
  const actions = useMemo(() => ({
    setValue: (key: keyof T & string, value: any) => form.setValue(key, value),
    setValues: (values: Partial<T>) => form.setValues(values),
    submit: () => form.submit(),
    reset: () => form.reset(),
    validate: () => form.validate(),
    loadRelationOptions: (field: FieldDef<T>) => form.loadRelationOptions(field),
    searchOptions: (field: FieldDef<T>, search: string) => form.searchOptions(field, search),
  }), [form]);
  return { ...form.getState(), mode: form.getMode(), ...actions };
}
