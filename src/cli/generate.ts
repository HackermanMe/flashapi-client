/** Turns the OpenAPI document of a FlashAPI server into TypeScript. */

export interface Schema {
  $ref?: string;
  type?: string | string[];
  nullable?: boolean;
  enum?: unknown[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
}

interface Entity {
  schema: string;
  create?: string;
  update?: string;
  filters?: string[];
}

export interface Document {
  components?: { schemas?: Record<string, Schema> };
  'x-flashapi'?: { entities?: Record<string, Entity> };
}

const IDENTIFIER = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;
const RESERVED = new Set(['Entities', 'Partial', 'Record']); // names the generated file uses itself

export function generateTypes(document: Document): string {
  const entities = document['x-flashapi']?.entities;
  if (!entities) {
    throw new Error('This document has no x-flashapi section: it needs a FlashAPI server that describes its entities '
      + '(spring-flashapi 6, python-flashapi 0.6, or later)');
  }
  const schemas = document.components?.schemas ?? {};
  const wanted = new Map<string, string>(); // name -> interface, in the order they are needed

  const declare = (name: string): string => {
    const schema = Object.hasOwn(schemas, name) ? schemas[name] : undefined;
    if (!schema) throw new Error(`The document names the schema ${JSON.stringify(name)} and does not have it`);
    if (!IDENTIFIER.test(name) || RESERVED.has(name)) {
      throw new Error(`${JSON.stringify(name)} cannot be the name of a TypeScript interface here`);
    }
    if (wanted.has(name)) return name;
    wanted.set(name, ''); // before its fields: a schema can refer to itself
    const required = new Set(schema.required ?? []);
    const fields = Object.entries(schema.properties ?? {}).map(([field, value]) =>
      `  ${IDENTIFIER.test(field) ? field : JSON.stringify(field)}${required.has(field) ? '' : '?'}: ${typeOf(value)};\n`);
    wanted.set(name, `export interface ${name} {\n${fields.join('')}}\n`);
    return name;
  };

  const typeOf = (schema: Schema): string => {
    const parts = new Set(partsOf(schema));
    if (schema.nullable) parts.add('null');
    return parts.has('unknown') ? 'unknown' : [...parts].join(' | ');
  };

  const partsOf = (schema: Schema): string[] => {
    if (schema.$ref) return [declare(schema.$ref.slice(schema.$ref.lastIndexOf('/') + 1))];
    if (schema.enum) return schema.enum.map(value => JSON.stringify(value));
    const choices = schema.anyOf ?? schema.oneOf;
    if (choices) return choices.flatMap(choice => typeOf(choice).split(' | '));
    return [schema.type ?? 'unknown'].flat().map(type => {
      switch (type) {
        case 'string': case 'boolean': case 'null': return type;
        case 'integer': case 'number': return 'number';
        case 'array': return arrayOf(typeOf(schema.items ?? {}));
        case 'object': return 'Record<string, unknown>';
        default: return 'unknown';
      }
    });
  };

  const entries = Object.entries(entities).map(([path, entity]) => {
    const record = declare(entity.schema);
    const create = entity.create ? declare(entity.create) : `Partial<${record}>`;
    const update = entity.update ? declare(entity.update) : entity.create ? `Partial<${create}>` : create;
    const filters = (entity.filters ?? []).map(name => JSON.stringify(name)).join(' | ') || 'never';
    return `  ${JSON.stringify(path)}: {\n    record: ${record};\n    create: ${create};\n    update: ${update};\n`
      + `    filters: ${filters};\n  };\n`;
  });

  return '// Written by flashapi-types from the OpenAPI document of the server. Do not edit: run it again.\n\n'
    + [...wanted.values()].join('\n')
    + `\n/** For \`new FlashClient<Entities>(...)\`: \`client.entity('...')\` then knows its records and its filters. */\n`
    + `export interface Entities {\n${entries.join('')}}\n`;
}

function arrayOf(item: string): string {
  return item.includes(' | ') ? `(${item})[]` : `${item}[]`;
}
