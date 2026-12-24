import type { MaybeRefOrGetter } from 'vue';
import { FormController } from '../form-controller.js';
import type { FieldDef, FormConfig, FormState } from '../types.js';
import { useController } from './adapter.js';

/** The state of a form, for one you draw yourself: `form.values.value`, or everything in `form.state.value`. */
export function useFlashForm<T = any>(config: MaybeRefOrGetter<FormConfig<T>>) {
  const { controller: form, state, refs } =
    useController<FormState<T>, FormConfig<T>, FormController<T>>((given) => new FormController<T>(given), config);
  return {
    state,
    ...refs,
    get mode() { return form.getMode(); },
    setValue: (key: keyof T & string, value: any) => form.setValue(key, value),
    setValues: (values: Partial<T>) => form.setValues(values),
    submit: () => form.submit(),
    reset: () => form.reset(),
    validate: () => form.validate(),
    loadRelationOptions: (field: FieldDef<T>) => form.loadRelationOptions(field),
    searchOptions: (field: FieldDef<T>, search: string) => form.searchOptions(field, search),
  };
}
