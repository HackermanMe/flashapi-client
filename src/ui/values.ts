import type { FlashClient } from '../client.js';
import type { EntityResource } from '../resource.js';
import type { EntityDescription, FieldDescription } from '../types.js';
import type { ColumnDef, ColumnInput, FieldDef, FieldInput, FieldType } from './types.js';
import type { Messages, TextOptions } from './messages.js';

/** The operations of an entity, with or without the generated types. */
export function resourceOf<T = any>(client: FlashClient<any>, entity: string): EntityResource<T> {
  return (client as FlashClient).entity<T>(entity);
}

/** The key of a record, whatever its name. */
export function keyOf(row: any, keyField?: string): string | number {
  return (keyField ? row?.[keyField] : undefined) ?? row?.id ?? row?.tracking_id;
}

const NAMES = ['name', 'title', 'label', 'nom', 'titre', 'libelle', 'designation', 'code', 'login', 'username', 'email'];

/** What people call a record. */
export function labelOf(row: any, display?: string, keyField?: string): string {
  if (row === null || row === undefined) return '';
  if (typeof row !== 'object') return String(row);
  if (display && row[display] !== null && row[display] !== undefined) return String(row[display]);
  const known = NAMES.find((name) => typeof row[name] === 'string' && row[name]);
  return String(known ? row[known] : keyOf(row, keyField) ?? '');
}

/** `unitPrice`, `unit_price` and `categoryId` become `Unit price` and `Category`. */
export function humanize(name: string): string {
  const words = name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function labelFor(texts: TextOptions, entity: string, field: string): string {
  return texts.labels?.[`${entity}.${field}`] ?? texts.labels?.[field] ?? humanize(field.replace(/(.)(_id|Id)$/, '$1'));
}

export function entityLabel(texts: TextOptions, path: string): string {
  return texts.labels?.[path] ?? humanize(path);
}

/** The columns or the fields are written by the server when none is given, or when some are only named. */
export function isDescribed(given: readonly unknown[] | undefined): boolean {
  return given === undefined || given.some((one) => typeof one === 'string');
}

/** The date of the deletion: only the deleted records have one. */
export const DELETION = /^deleted_?at$/i;

function typeOf(field: FieldDescription): FieldType {
  if (field.relation) return 'relation';
  if (field.enum) return 'select';
  if (Array.isArray(field.type)) return 'json'; // an object or an array
  switch (field.type) {
    case 'integer':
    case 'number': return 'number';
    case 'boolean': return 'checkbox';
    case 'array':
    case 'object': return 'json';
  }
  switch (field.format) {
    case 'date': return 'date';
    case 'date-time': return 'datetime';
    case 'time': return 'time';
    case 'email': return 'email';
    case 'password': return 'password';
  }
  if (!field.read && field.type === 'string') return 'password';
  return field.multiline ? 'textarea' : 'text';
}

const COLUMN_TYPES: Partial<Record<FieldType, ColumnDef['type']>> = {
  number: 'number', checkbox: 'boolean', date: 'date', datetime: 'datetime', time: 'text', select: 'badge',
  relation: 'relation', json: 'json',
};

function merged<D extends { key: string }>(all: D[], given: readonly (string | { key: string })[] | undefined): D[] {
  if (!given) return all;
  return given.map((one) => {
    const key = typeof one === 'string' ? one : one.key;
    const described = all.find((candidate) => candidate.key === key);
    return { ...described, ...(typeof one === 'string' ? { key } : one) } as D;
  });
}

export function columnsOf(entity: EntityDescription, texts: TextOptions, given?: readonly ColumnInput[]): ColumnDef[] {
  const named = given?.map((one) => typeof one === 'string' ? one : one.key);
  const all = entity.fields.filter((field) => field.read || field.relation?.expand).map((field): ColumnDef => {
    const type = typeOf(field);
    return {
      key: field.name,
      label: labelFor(texts, entity.path, field.name),
      type: COLUMN_TYPES[type] ?? 'text',
      sortable: type !== 'relation' && type !== 'json',
      filterable: type !== 'json' && field.name !== entity.key,
      // a key that is not in the answers is filtered through its relation (Spring)
      filterKey: field.relation && !field.read ? `${field.relation.expand}.${field.relation.key}` : field.name,
      options: field.enum?.map((value) => ({ value, label: String(value) })),
      relation: field.relation,
      zoned: field.zoned,
      deletion: DELETION.test(field.name),
    };
  });
  // a long text or a document makes a list unreadable: they are in the form, and here when you name them
  const usual = all.filter((column) => named || !(column.type === 'json' || entity.fields.some((field) => field.name === column.key && field.multiline)));
  return merged(usual, given).map((column) => ({ ...column, label: column.label ?? labelFor(texts, entity.path, column.key) }));
}

export function fieldsOf(
  entity: EntityDescription, texts: TextOptions, mode: 'create' | 'edit', given?: readonly FieldInput[],
): FieldDef[] {
  const all = entity.fields.filter((field) => mode === 'create' ? field.create : field.update).map((field): FieldDef => {
    const writeOnly = !field.read && !field.relation;
    return {
      key: field.name,
      label: labelFor(texts, entity.path, field.name),
      type: typeOf(field),
      required: field.required && (mode === 'create' || !writeOnly) && field.type !== 'boolean',
      nullable: field.nullable ?? !field.required,
      writeOnly,
      whole: field.type === 'integer',
      min: field.minimum,
      max: field.maximum,
      minLength: field.minLength,
      maxLength: field.maxLength,
      options: field.enum?.map((value) => ({ value, label: String(value) })),
      entity: field.relation?.path,
      relation: field.relation,
      zoned: field.zoned,
    };
  });
  return merged(all, given).map((field) => ({ ...field, label: field.label ?? labelFor(texts, entity.path, field.key) }));
}

const two = (value: number) => String(value).padStart(2, '0');

/** `2026-01-05` is a day, not midnight in London: it must not move with the time zone of the reader. */
export function dateOf(value: unknown): Date {
  const day = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value as string | number);
}

/** The text of a cell. */
export function formatValue(column: ColumnDef, value: any, row: any, texts: Messages, lang?: string): string {
  if (column.type === 'relation' && column.relation) {
    const target = column.relation.expand ? row?.[column.relation.expand] : undefined;
    if (target) return labelOf(target, undefined, column.relation.key);
  }
  if (value === null || value === undefined || value === '') return '-';
  switch (column.type) {
    case 'boolean': return value ? texts.yes : texts.no;
    case 'date':
    case 'datetime': {
      const date = dateOf(value);
      if (isNaN(date.getTime())) return String(value);
      return column.type === 'date'
        ? date.toLocaleDateString(lang)
        : date.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
    }
    case 'number': return typeof value === 'number' ? value.toLocaleString(lang, { maximumFractionDigits: 20 }) : String(value);
    default: return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}

/** What goes in the input for a value of the server. */
export function toInput(field: FieldDef, value: any, row?: any): any {
  if (field.relation?.expand && (value === undefined || value === null)) {
    value = row?.[field.relation.expand]?.[field.relation.key];
  }
  if (field.type === 'checkbox') return !!value;
  if (value === undefined || value === null) return '';
  switch (field.type) {
    case 'date': return String(value).slice(0, 10);
    case 'datetime': {
      const text = String(value);
      if (!/(Z|[+-]\d{2}:?\d{2})$/.test(text)) return text.replace(' ', 'T').slice(0, 19);
      const date = new Date(text);
      return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${
        two(date.getMinutes())}:${two(date.getSeconds())}`;
    }
    case 'json': return JSON.stringify(value, null, 2);
    default: return value;
  }
}

/** What goes to the server for what was typed. Throws on a text that is not JSON. */
export function fromInput(field: FieldDef, value: any): any {
  if (value === '' || value === null || value === undefined) return value;
  switch (field.type) {
    case 'number': return typeof value === 'number' ? value : Number(value);
    case 'datetime': return field.zoned ? new Date(value).toISOString() : value;
    case 'json': return JSON.parse(value);
    default: return value;
  }
}

/** The option that was chosen: a select only knows texts. */
export function chosen(options: readonly { value: string | number }[] | undefined, text: string): string | number {
  return options?.find((option) => String(option.value) === text)?.value ?? text;
}

export function isAbort(error: any): boolean {
  return error?.name === 'AbortError';
}
