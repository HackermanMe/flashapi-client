import type { EntityResource } from '../resource.js';
import type { EntityDescription, FieldProblem } from '../types.js';
import type { FieldDef, FormConfig, FormMode, FormState, RelationState, SelectOption } from './types.js';
import { messagesOf, type Messages } from './messages.js';
import { Store } from './store.js';
import { chosen, fieldsOf, fromInput, isAbort, isDescribed, keyOf, labelOf, resourceOf, toInput } from './values.js';

export type FormListener<T> = (state: FormState<T>) => void;

const PAGE = 100;
const isEmpty = (value: unknown) => value === '' || value === null || value === undefined;

export class FormController<T = any> extends Store<FormState<T>, FormConfig<T>> {
  private resource: EntityResource<T>;
  /** What the server had: null when the record is not known. */
  private original: Record<string, unknown> | null = null;
  /** What the inputs held at first, or when they were last saved. */
  private start: Record<string, unknown> | null = null;
  private record: any = null;
  private description: EntityDescription | null = null;
  private running: AbortController | null = null;
  private readonly cached = new Map<string, SelectOption[]>();
  private readonly searches = new Map<string, { timer?: ReturnType<typeof setTimeout>; asked: number }>();

  constructor(config: FormConfig<T>) {
    super({ values: {}, errors: {}, error: null, loading: false, submitting: false, fields: [], relations: {} }, config);
    this.resource = resourceOf<T>(config.client, config.entity);
    if (isDescribed(config.fields)) this.state.loading = true;
    else this.fill(config.fields as FieldDef<T>[], config.initialData);
    if (this.mustAsk()) this.state.loading = true;
  }

  get texts(): Messages {
    return messagesOf(this.config);
  }

  /** Another record, or other data for it, fills the form again. */
  protected override changed(config: FormConfig<T>, before: FormConfig<T>): void {
    const changed = config.client !== before.client || config.entity !== before.entity || config.id !== before.id
      || JSON.stringify(config.initialData) !== JSON.stringify(before.initialData);
    if (changed) {
      this.resource = resourceOf<T>(config.client, config.entity);
      if (config.entity !== before.entity || config.client !== before.client) this.description = null;
      this.record = null;
      const fields = this.described(config);
      if (fields && !this.mustAsk()) this.fill(fields, config.initialData);
      this.mount();
    } else if (JSON.stringify(config.fields) !== JSON.stringify(before.fields) || config.labels !== before.labels) {
      const fields = this.described(config);
      if (fields) this.update({ fields });
    }
  }

  override mount(): void {
    void this.load();
  }

  override unmount(): void {
    this.running?.abort();
    for (const search of this.searches.values()) clearTimeout(search.timer);
  }

  destroy(): void {
    this.unmount();
  }

  getMode(): FormMode {
    return this.config.mode ?? (this.config.id !== undefined ? 'edit' : 'create');
  }

  /** Something was typed and is not saved. */
  isDirty(): boolean {
    const { values, fields } = this.state;
    return this.start !== null && fields.some((field) => (values as any)[field.key] !== this.start![field.key]);
  }

  // ─── Loading ──────────────────────────────────────────────────────────────

  private mustAsk(): boolean {
    return this.getMode() === 'edit' && this.config.id !== undefined && this.config.initialData === undefined;
  }

  private described(config: FormConfig<T>): FieldDef<T>[] | null {
    if (!isDescribed(config.fields)) return config.fields as FieldDef<T>[];
    return this.description && fieldsOf(this.description, config, this.getMode(), config.fields) as FieldDef<T>[];
  }

  /** What the server has to say before the form can show: its fields, the record, the choices of the relations. */
  async load(): Promise<void> {
    this.running?.abort();
    const { signal } = this.running = new AbortController();
    const asked = isDescribed(this.config.fields) && !this.description || this.mustAsk() && !this.record;
    if (asked) this.update({ loading: true, error: null });
    try {
      if (isDescribed(this.config.fields) && !this.description) {
        const all = await this.config.client.describe();
        if (signal.aborted) return;
        if (!all) throw new Error(this.texts.notDescribed);
        const operation = this.getMode() === 'edit' ? 'update' : 'create';
        const description = all.find((entity) => entity.path === this.config.entity);
        if (!description?.operations.includes(operation)) throw new Error(this.texts.notAllowed);
        this.description = description;
      }
      const fields = this.described(this.config)!;
      if (this.mustAsk() && !this.record) {
        const expand = fields.flatMap((field) => field.relation?.expand ?? []);
        const { data } = await this.resource.get(this.config.id!, expand.length > 0 ? { expand } : {}, signal);
        if (signal.aborted) return;
        this.record = data;
      }
      if (asked) this.fill(fields, this.record ?? this.config.initialData);
      this.update({ loading: false });
      await Promise.all(this.state.fields.filter((field) => field.type === 'relation' && !field.options && field.entity)
        .map((field) => this.findOptions(field, '')));
    } catch (error: any) {
      if (isAbort(error) || signal.aborted) return;
      this.update({ loading: false, error: error?.message ?? String(error) });
    }
  }

  private fill(fields: FieldDef<T>[], record: any): void {
    const values: Record<string, unknown> = {};
    const known: Record<string, unknown> = {};
    for (const field of fields) {
      const { relation } = field;
      const given = record?.[field.key] !== undefined || relation?.expand && record?.[relation.expand] !== undefined;
      if (given) known[field.key] = values[field.key] = toInput(field, record[field.key], record);
      else values[field.key] = field.defaultValue !== undefined ? field.defaultValue : field.type === 'checkbox' ? false : '';
    }
    this.original = record ? known : null;
    this.start = values;
    this.record = record ?? null;
    this.update({ fields, values: values as Partial<T>, errors: {}, error: null });
  }

  // ─── Values ───────────────────────────────────────────────────────────────

  setValue(key: keyof T & string, value: any): void {
    const errors = { ...this.state.errors };
    delete errors[key];
    this.update({ values: { ...this.state.values, [key]: value }, errors });
  }

  setValues(values: Partial<T>): void {
    this.update({ values: { ...this.state.values, ...values }, errors: {} });
  }

  /** Back to the record, or to an empty form. */
  reset(): void {
    this.fill(this.state.fields, this.record);
    this.update({ submitting: false });
  }

  // ─── Relations ────────────────────────────────────────────────────────────

  private optionOf(field: FieldDef<T>, item: any): SelectOption {
    return { value: keyOf(item, field.relation?.key), label: labelOf(item, field.display, field.relation?.key) };
  }

  /** The records whose text matches, a page of them. The one already chosen always stays in the list. */
  async findOptions(field: FieldDef<T>, search: string): Promise<void> {
    if (!field.entity) return;
    const state = this.searches.get(field.key) ?? { asked: 0 };
    this.searches.set(field.key, state);
    const asked = ++state.asked;
    const show = (relation: Partial<RelationState>) => {
      const before = this.state.relations[field.key] ?? { options: [], more: false, search: '' };
      this.update({ relations: { ...this.state.relations, [field.key]: { ...before, ...relation } } });
    };
    const current = this.currentOption(field);
    show({ search, ...(current && !this.state.relations[field.key] && { options: [current] }) });
    try {
      const { data, meta } = await resourceOf(this.config.client, field.entity)
        .list({ page: 0, size: PAGE, search: search || undefined });
      if (asked !== state.asked) return;
      const options = data.map((item) => this.optionOf(field, item));
      const chosenNow = this.currentOption(field);
      if (chosenNow && !options.some((option) => option.value === chosenNow.value)) options.unshift(chosenNow);
      show({ options, more: this.state.relations[field.key]!.more || meta.totalPages > 1 });
    } catch (error: any) {
      if (asked === state.asked) this.update({ error: error?.message ?? String(error) });
    }
  }

  /** The same, when the typing stops. */
  searchOptions(field: FieldDef<T>, search: string): void {
    const state = this.searches.get(field.key) ?? { asked: 0 };
    this.searches.set(field.key, state);
    clearTimeout(state.timer);
    this.update({
      relations: { ...this.state.relations, [field.key]: { options: [], more: true, ...this.state.relations[field.key], search } },
    });
    state.timer = setTimeout(() => this.findOptions(field, search), 300);
  }

  private currentOption(field: FieldDef<T>): SelectOption | null {
    const value = (this.state.values as any)[field.key];
    if (isEmpty(value)) return null;
    const shown = this.state.relations[field.key]?.options.find((option) => String(option.value) === String(value));
    if (shown) return shown;
    const target = field.relation?.expand ? this.record?.[field.relation.expand] : null;
    if (target && String(keyOf(target, field.relation!.key)) === String(value)) return this.optionOf(field, target);
    return { value, label: String(value) };
  }

  /** Every choice of a relation, up to 1000, for a form of your own. */
  async loadRelationOptions(field: FieldDef<T>): Promise<SelectOption[]> {
    if (!field.entity) return [];

    const cached = this.cached.get(field.key);
    if (cached) return cached;

    this.update({ loading: true });
    try {
      const target = resourceOf(this.config.client, field.entity);
      const options: SelectOption[] = [];
      for (let page = 0, pages = 1; page < pages && page < 10; page++) {
        const { data, meta } = await target.list({ page, size: PAGE });
        options.push(...data.map((item) => this.optionOf(field, item)));
        pages = meta.totalPages;
      }
      this.cached.set(field.key, options);
      return options;
    } catch {
      return [];
    } finally {
      this.update({ loading: false });
    }
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  private problemOf(field: FieldDef<T>, value: any): string | null {
    const { texts } = this;
    if (isEmpty(value)) return field.required ? texts.required(field.label) : null;
    switch (field.type) {
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) return texts.email;
        break;
      case 'json':
        try { fromInput(field, value); } catch { return texts.json; }
        return null;
      case 'number': {
        const number = Number(value);
        if (isNaN(number)) return texts.number;
        if (field.whole && !Number.isInteger(number)) return texts.whole;
        if (field.min !== undefined && number < field.min) return texts.min(field.min);
        if (field.max !== undefined && number > field.max) return texts.max(field.max);
        return null;
      }
    }
    if (typeof value === 'string') {
      if (field.maxLength !== undefined && value.length > field.maxLength) return texts.tooLong(field.maxLength);
      if (field.minLength !== undefined && value.length < field.minLength) return texts.tooShort(field.minLength);
    }
    return null;
  }

  validate(): boolean {
    const errors: Partial<Record<keyof T & string, string>> = {};
    for (const field of this.state.fields) {
      const problem = this.problemOf(field, (this.state.values as any)[field.key]);
      if (problem) errors[field.key] = problem;
    }
    this.update({ errors, error: null });
    return Object.keys(errors).length === 0;
  }

  /** What changed, typed as the server expects it. */
  private body(): Partial<T> {
    const editing = this.getMode() === 'edit';
    const body: Record<string, unknown> = {};
    for (const field of this.state.fields) {
      let value = (this.state.values as any)[field.key];
      if (editing && this.original && field.key in this.original && value === this.original[field.key]) continue;
      if (field.type === 'select' || field.type === 'relation') {
        value = chosen(field.options ?? this.state.relations[field.key]?.options ?? this.cached.get(field.key), String(value ?? ''));
      }
      if (!isEmpty(value)) {
        body[field.key] = fromInput(field, value);
        continue;
      }
      const isText = !field.type || field.type === 'text' || field.type === 'textarea' || field.type === 'email';
      if (field.writeOnly && editing) continue;
      if (isText && (field.nullable === undefined || !field.nullable && editing)) body[field.key] = '';
      else if (editing) body[field.key] = null;
      // on a create, what is empty is left to the server
    }
    return body as Partial<T>;
  }

  async submit(): Promise<boolean> {
    if (this.state.submitting || this.state.loading || !this.validate()) return false;

    this.update({ submitting: true });
    try {
      const body = this.body();
      let data: T;
      if (this.getMode() === 'edit' && this.config.id !== undefined) {
        const unchanged = this.original && Object.keys(body).length === 0;
        data = unchanged ? this.record : (await this.resource.update(this.config.id, body)).data;
        this.start = { ...this.state.values };
      } else {
        data = (await this.resource.create(body)).data;
        this.start = { ...this.state.values };
      }
      this.update({ submitting: false });
      this.config.onSuccess?.(data);
      return true;
    } catch (error: any) {
      // by its shape: this file is not in the same bundle as the class
      const details: FieldProblem[] = Array.isArray(error?.details) ? error.details : [];
      const errors: Partial<Record<keyof T & string, string>> = {};
      const others: string[] = [];
      for (const { field, message } of details) {
        const known = this.state.fields.find((one) => one.key === field || one.relation?.expand === field);
        if (known) errors[known.key] = message;
        else others.push(`${field}: ${message}`);
      }
      const explained = Object.keys(errors).length > 0;
      this.update({
        submitting: false,
        errors: explained ? errors : this.state.errors,
        error: others.join(' ') || (explained ? null : error?.message ?? String(error)),
      });
      this.config.onError?.(error);
      return false;
    }
  }
}
