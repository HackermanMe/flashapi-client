import { describe, expect, it } from 'vitest';
import { generateTypes, type Document } from './generate.js';

const document = (schemas: object, entity: object = {}): Document => ({
  components: { schemas: schemas as never },
  'x-flashapi': { entities: { products: { schema: 'Product', filters: ['id', 'name'], ...entity } } },
});

describe('generateTypes', () => {
  it('reads what the Java server writes', () => {
    const types = generateTypes(document({
      Product: {
        type: 'object', required: ['id', 'state', 'brand'],
        properties: {
          id: { type: 'integer', format: 'int64' },
          state: { type: 'string', enum: ['NEW', 'OLD'], nullable: true },
          brand: { $ref: '#/components/schemas/Brand' },
        },
      },
      Brand: { type: 'object', properties: { product: { $ref: '#/components/schemas/Product' } } },
      ProductCreateInput: { type: 'object', required: ['state'], properties: { state: { type: 'string', enum: ['NEW', 'OLD'] } } },
      ProductUpdateInput: { type: 'object', properties: { brandId: { type: 'integer', nullable: true } } },
      Unused: { type: 'object' },
    }, { create: 'ProductCreateInput', update: 'ProductUpdateInput' }));

    expect(types).toContain('export interface Product {\n  id: number;\n  state: "NEW" | "OLD" | null;\n  brand: Brand;\n}');
    expect(types).toContain('  brandId?: number | null;');
    expect(types).toContain(
      '  "products": {\n    record: Product;\n    create: ProductCreateInput;\n    update: ProductUpdateInput;\n    filters: "id" | "name";\n  };');
    expect(types).not.toContain('Unused');
  });

  it('reads what the Python server writes', () => {
    const types = generateTypes(document({
      Product: {
        type: 'object', required: ['id', 'price', 'tags', 'any'],
        properties: {
          id: { type: 'integer' }, price: { type: ['number', 'null'] },
          tags: { type: ['object', 'array', 'null'] }, any: {}, 'odd name': { type: 'boolean' },
        },
      },
      ProductCreate: { type: 'object', properties: { names: {
        anyOf: [{ type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }] } }, { type: 'null' }],
      } } },
    }, { create: 'ProductCreate' }));

    expect(types).toContain('  price: number | null;');
    expect(types).toContain('  tags: Record<string, unknown> | unknown[] | null;');
    expect(types).toContain('  any: unknown;');
    expect(types).toContain('  "odd name"?: boolean;');
    expect(types).toContain('  names?: (string | null)[] | null;');
    expect(types).toContain('    update: Partial<ProductCreate>;');
  });

  it('refuses a document it cannot read, and a name that would be code', () => {
    expect(() => generateTypes({})).toThrow('x-flashapi');
    expect(() => generateTypes(document({}))).toThrow('"Product"');
    expect(() => generateTypes(document({ 'A {} evil(); interface B': {} }, { schema: 'A {} evil(); interface B' })))
      .toThrow('cannot be the name');
  });
});
