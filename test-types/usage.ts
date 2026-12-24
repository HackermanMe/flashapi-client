// Compiled by `npm run lint`, never run: every @ts-expect-error is a mistake the types must catch.
import { FlashClient, type EntityResource } from '../src/index.js';
import { FormController } from '../src/ui/form-controller.js';
import { TableController } from '../src/ui/table-controller.js';
import { useFlashEntity } from '../src/ui/react/use-entity.js';

interface Product { id: number; name: string; price: number | null }
interface ProductCreate { name: string; price?: number | null; brandId?: number }

export interface Entities {
  'products': { record: Product; create: ProductCreate; update: Partial<ProductCreate>; filters: 'id' | 'name' | 'price' };
}

const typed = new FlashClient<Entities>({ baseUrl: 'http://localhost/api' });
const products = typed.entity('products');

export async function withGeneratedTypes(): Promise<number | null> {
  await products.create({ name: 'Desk', brandId: 1 });
  await products.update(1, { price: 2 });
  await products.bulkUpdate([{ id: 1, price: 2 }]);
  await products.list({ filters: { price: { gte: 1 }, 'brand.id': { eq: 1 } } });
  // @ts-expect-error no such entity
  typed.entity('prodcts');
  // @ts-expect-error name is required
  await products.create({ price: 1 });
  // @ts-expect-error no such field
  await products.update(1, { pric: 2 });
  // @ts-expect-error no such filter
  await products.list({ filters: { pric: { gte: 1 } } });
  // @ts-expect-error no such filter
  await products.export({ format: 'csv', filters: { pric: { gte: 1 } } });
  await products.stats({ groupBy: 'name', metrics: ['sum:price', 'avg:price'], filters: { price: { gte: 1 } } });
  // @ts-expect-error no such field
  await products.stats({ groupBy: 'nam' });
  // @ts-expect-error no such field
  await products.stats({ metrics: ['sum:pric'] });
  // @ts-expect-error no such operator
  await products.list({ filters: { price: { above: 1 } } });
  return (await products.get(1)).data.price;
}

export async function withYourOwnTypes(filters: Record<string, { eq: string }>): Promise<string> {
  const plain = new FlashClient({ baseUrl: 'http://localhost/api' });
  const own: EntityResource<Product> = plain.entity<Product>('products');
  await own.create({ price: 1 });
  await own.list({ filters });
  return (await own.get(1)).data.name;
}

/** The table, the form and the hooks take both. */
export function withTheHelpers(): unknown[] {
  const own: EntityResource<Product> = products;
  return [
    own, useFlashEntity<Product>(typed, 'products'),
    new TableController<Product>({ client: typed, entity: 'products', columns: [] }),
    new FormController<Product>({ client: typed, entity: 'products', fields: [] }),
  ];
}
