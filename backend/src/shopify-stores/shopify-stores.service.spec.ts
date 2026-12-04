import { ConflictException } from '@nestjs/common';
import { ShopifyStoresService } from './shopify-stores.service';
import { ShopifyStore } from './entities/shopify-store.entity';

/**
 * Renaming a store is a data migration, not a field edit: `internalName` is the
 * key that orders, tour mappings and every user's store-access list refer to it
 * by.
 *
 * Orders and tour mappings follow automatically — they are foreign keys declared
 * ON UPDATE CASCADE. `users.accessibleShopifyStores` does not, because it is a
 * JSON array of names that no constraint can reach inside. These tests exist
 * mainly to stop that second half being dropped: without it a travel agent
 * silently loses access to the store the morning after a rename.
 */
describe('ShopifyStoresService — renaming a store', () => {
  let service: ShopifyStoresService;
  let repo: any;
  let manager: any;
  let store: ShopifyStore;

  beforeEach(() => {
    store = Object.assign(new ShopifyStore(), {
      id: 'store-uuid',
      internalName: 'EN',
      shopifyDomain: 'saharies.myshopify.com',
      status: 'active', // isActive is a derived getter — set the column it reads
    });

    manager = {
      save: jest.fn().mockImplementation(async (_entity, value) => value),
      query: jest.fn().mockResolvedValue([[], 2]),
    };

    repo = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (value) => value),
      manager: {
        transaction: jest.fn().mockImplementation(async (fn: any) => fn(manager)),
      },
    };

    service = new ShopifyStoresService(repo, { syncStore: jest.fn() } as any);
    jest.spyOn(service, 'findOne').mockResolvedValue(store);
    jest.spyOn((service as any).logger, 'log').mockImplementation(() => undefined);
  });

  it('rewrites the name inside every user store-access list', async () => {
    await service.update('store-uuid', { internalName: 'EN-UK' } as any);

    expect(manager.query).toHaveBeenCalledTimes(1);
    const [sql, params] = manager.query.mock.calls[0];

    expect(sql).toMatch(/UPDATE "users"/i);
    expect(sql).toMatch(/accessibleShopifyStores/);
    expect(params).toEqual(['EN', 'EN-UK']);
  });

  it('saves the new name and the access lists in one transaction', async () => {
    await service.update('store-uuid', { internalName: 'EN-UK' } as any);

    expect(repo.manager.transaction).toHaveBeenCalledTimes(1);
    expect(manager.save).toHaveBeenCalledWith(
      ShopifyStore,
      expect.objectContaining({ internalName: 'EN-UK' }),
    );
  });

  it('refuses a name another store already uses', async () => {
    repo.findOne.mockResolvedValue(
      Object.assign(new ShopifyStore(), { id: 'other', internalName: 'ES' }),
    );

    await expect(service.update('store-uuid', { internalName: 'ES' } as any)).rejects.toThrow(
      ConflictException,
    );
    expect(manager.query).not.toHaveBeenCalled();
    expect(repo.manager.transaction).not.toHaveBeenCalled();
  });

  it('treats a credentials-only edit as an ordinary update', async () => {
    await service.update('store-uuid', { accessToken: 'shpat_new' } as any);

    expect(repo.manager.transaction).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalled();
  });

  it('does not treat resubmitting the same name as a rename', async () => {
    await service.update('store-uuid', { internalName: 'EN' } as any);

    expect(repo.manager.transaction).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
  });

  it('ignores surrounding whitespace when deciding if it is a rename', async () => {
    await service.update('store-uuid', { internalName: '  EN  ' } as any);

    expect(repo.manager.transaction).not.toHaveBeenCalled();
  });
});
