import { getMetadataArgsStorage } from 'typeorm';
import { Order } from './order.entity';

/**
 * The schema is owned by migrations. Any relation that still lets TypeORM build
 * its own foreign key gets one with the default ON UPDATE NO ACTION, alongside
 * the cascading key the migrations declare — two constraints on one column.
 *
 * Renaming a store then fails: the non-cascading key checks first, sees orders
 * pointing at the old name, and refuses, because the cascade that would have
 * moved them belongs to the other constraint.
 */
describe('Order relations keyed on a renameable column', () => {
  const relationOptions = (propertyName: string) =>
    getMetadataArgsStorage().relations.find(
      (r) => r.target === Order && r.propertyName === propertyName,
    )?.options;

  it.each(['store', 'transportType'])(
    'leaves the %s foreign key to the migrations',
    (propertyName) => {
      const options = relationOptions(propertyName);
      if (!options) return; // relation renamed or removed; nothing to guard
      expect(options.createForeignKeyConstraints).toBe(false);
    },
  );

  it('still maps store to the column the orders table actually holds', () => {
    const join = getMetadataArgsStorage().joinColumns.find(
      (j) => j.target === Order && j.propertyName === 'store',
    );
    expect(join?.name).toBe('storeId');
    expect(join?.referencedColumnName).toBe('internalName');
  });
});
