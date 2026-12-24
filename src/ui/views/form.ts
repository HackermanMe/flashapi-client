import type { FormController } from '../form-controller.js';
import type { FieldDef, SelectOption } from '../types.js';
import { classes, errorBox, type FormProps, type Node, type Ui } from './core.js';

const INPUTS: Record<string, string> = {
  number: 'number', email: 'email', password: 'password', date: 'date', time: 'time', datetime: 'datetime-local',
};

export function formView(ui: Ui, form: FormController, props: FormProps): Node {
  const { h } = ui;
  const { texts } = form;
  const state = form.getState();
  const { className, onCancel, cancelLabel = texts.cancel } = props;
  const label = props.submitLabel ?? (form.getMode() === 'edit' ? texts.update : texts.create);

  if (state.loading && state.fields.length === 0) {
    return h('div', { class: classes('flash-form', className), 'aria-busy': 'true' },
      [0, 1, 2].map((line) => h('div', { key: line, class: 'flash-form-field' }, h('span', { class: 'flash-table-skeleton' }))),
      h('span', { class: 'flash-hidden', role: 'status' }, texts.loading));
  }
  if (state.fields.length === 0) {
    return h('div', { class: classes('flash-form', className) }, errorBox(h, state.error, { label: texts.retry, onClick: () => form.load() }));
  }
  return h('form', {
    class: classes('flash-form', className), novalidate: true,
    onSubmit: async (event: any) => {
      event.preventDefault();
      event.stopPropagation(); // a form of the page may hold this one
      const element = event.currentTarget as HTMLFormElement;
      if (!(await form.submit())) setTimeout(() => element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    },
  },
    errorBox(h, state.error),
    state.fields.map((field) => fieldView(ui, form, field)),
    h('div', { class: 'flash-form-actions' },
      h('button', { type: 'submit', class: 'flash-form-submit', disabled: state.submitting }, state.submitting ? texts.saving : label),
      onCancel && h('button', { type: 'button', class: 'flash-form-cancel', disabled: state.submitting, onClick: onCancel }, cancelLabel)),
  );
}

function fieldView({ h, id }: Ui, form: FormController, field: FieldDef): Node {
  const { texts } = form;
  const state = form.getState();
  const inputId = `${id}-${field.key}`;
  const error = (state.errors as Record<string, string>)[field.key];
  const value = (state.values as Record<string, any>)[field.key];
  const help = field.help ?? (field.writeOnly && form.getMode() === 'edit' ? texts.unchanged : undefined);
  const set = (next: any) => form.setValue(field.key, next);
  const type = field.type ?? 'text';
  const common = {
    id: inputId,
    disabled: field.disabled || state.submitting,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': classes(error && `${inputId}-error`, help && `${inputId}-help`) || undefined,
    'aria-required': field.required ? 'true' : undefined,
  };
  const text = {
    ...common, value: value ?? '', placeholder: field.placeholder, maxlength: field.maxLength,
    onInput: (event: any) => set(event.target.value),
  };

  let control: Node;
  if (type === 'checkbox') {
    control = h('input', { ...common, type: 'checkbox', class: 'flash-form-checkbox', checked: !!value, onChange: (event: any) => set(event.target.checked) });
  } else if (type === 'select' || type === 'relation') {
    const relation = state.relations[field.key];
    const options: SelectOption[] = field.options ?? relation?.options ?? [];
    control = [
      relation?.more && h('input', {
        key: 'search', type: 'search', class: 'flash-form-input flash-form-lookup', value: relation.search, placeholder: texts.search,
        'aria-label': texts.searchIn(field.label), onInput: (event: any) => form.searchOptions(field, event.target.value),
      }),
      h('select', { ...common, key: 'select', class: 'flash-form-select', value: String(value ?? ''), onChange: (event: any) => set(event.target.value) },
        h('option', { value: '' }, texts.select(field.label)),
        options.map((option) => h('option', { key: option.value, value: String(option.value) }, option.label))),
    ];
  } else if (type === 'textarea' || type === 'json') {
    control = h('textarea', { ...text, class: classes('flash-form-textarea', type === 'json' && 'flash-form-json'), spellcheck: type === 'json' ? 'false' : undefined });
  } else {
    control = h('input', {
      ...text, type: INPUTS[type] ?? 'text', class: 'flash-form-input', min: field.min, max: field.max,
      step: type === 'number' ? (field.whole ? 1 : 'any') : type === 'datetime' || type === 'time' ? 1 : undefined,
      autocomplete: type === 'password' ? 'new-password' : undefined,
    });
  }

  return h('div', { key: field.key, class: classes('flash-form-field', type === 'checkbox' && 'flash-form-field-inline', error && 'flash-form-field-error') },
    h('label', { for: inputId, class: 'flash-form-label' }, field.label,
      field.required && h('span', { class: 'flash-form-required', 'aria-hidden': 'true' }, '*')),
    control,
    help && h('span', { id: `${inputId}-help`, class: 'flash-form-help' }, help),
    error && h('span', { id: `${inputId}-error`, class: 'flash-form-error-text' }, error),
  );
}
