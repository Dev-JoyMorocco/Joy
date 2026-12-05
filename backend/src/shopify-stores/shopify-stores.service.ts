import {
  Injectable,
  Logger,
  forwardRef,
  Inject,
  ConflictException,
  NotFoundException,
  InternalServerErrorException,
  HttpException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ShopifyStore, StoreStatus } from './entities/shopify-store.entity';
import { CreateShopifyStoreDto } from './dto/create-shopify-store.dto';
import { UpdateShopifyStoreDto } from './dto/update-shopify-store.dto';

@Injectable()
export class ShopifyStoresService {
  private readonly logger = new Logger(ShopifyStoresService.name);

  constructor(
    @InjectRepository(ShopifyStore)
    private shopifyStoresRepository: Repository<ShopifyStore>,
    // ⭐ ADD THIS: Inject SyncService (with forwardRef to avoid circular dependency)
    @Inject(forwardRef(() => 'SyncService'))
    private syncService: any, // Type as 'any' to avoid circular import
  ) {}

  async create(createDto: CreateShopifyStoreDto): Promise<ShopifyStore> {
    const store = this.shopifyStoresRepository.create(createDto);
    const savedStore = await this.shopifyStoresRepository.save(store);

    // 🚀 If store is active, trigger initial sync
    if (savedStore.isActive) {
      this.logger.log(`🔄 New active store created: ${savedStore.internalName}. Triggering initial sync...`);
      
      // ⭐ FIXED: Actually call the sync service
      setImmediate(() => {
        this.syncService.syncStore(savedStore.id).catch((error: any) => {
          this.logger.error(`❌ Initial sync failed for ${savedStore.internalName}: ${error.message}`);
        });
      });
    }

    return savedStore;
  }

  async update(id: string, updateDto: UpdateShopifyStoreDto): Promise<ShopifyStore> {
    try {
      return await this.applyUpdate(id, updateDto);
    } catch (error) {
      throw this.explainFailure(error, updateDto);
    }
  }

  /**
   * Turns a driver-level failure into something the Admin dialog can show.
   *
   * Everything that is not an HttpException reached the browser as
   * `{"statusCode":500,"message":"Internal server error"}`, which named neither
   * the field nor the cause — so a taken name, a column the database has not
   * been migrated for, and a genuine fault all looked the same on screen.
   */
  private explainFailure(error: any, updateDto: UpdateShopifyStoreDto): any {
    if (error instanceof HttpException) return error;

    const code = error?.code;
    const detail = error?.detail || error?.message || 'unknown error';

    if (code === '23505') {
      return new ConflictException(
        `Another store already uses the name "${updateDto.internalName}". Store names must be unique.`,
      );
    }

    if (code === '42703') {
      // e.g. shopify_stores.color before the AddStoreColor migration has run.
      return new InternalServerErrorException(
        `The database is missing a column this version of the API writes (${detail}). ` +
        `Redeploy the backend so its migrations run, then try again.`,
      );
    }

    if (code === '23503') {
      return new ConflictException(
        `Something still refers to this store and blocked the change (${detail}).`,
      );
    }

    this.logger.error(`❌ Store update failed: ${detail}`, error?.stack);
    return new InternalServerErrorException(`Could not save the store: ${detail}`);
  }

  private async applyUpdate(id: string, updateDto: UpdateShopifyStoreDto): Promise<ShopifyStore> {
    const store = await this.findOne(id);
    const wasInactive = !store.isActive;

    // A store's internalName is the key that orders, tour mappings and user
    // store-access lists refer to it by. Renaming it is therefore a data
    // migration, not a field edit, and has to happen in one transaction.
    const oldName = store.internalName;
    const newName = updateDto.internalName?.trim();
    const isRename = !!newName && newName !== oldName;

    if (isRename) {
      const taken = await this.shopifyStoresRepository.findOne({
        where: { internalName: newName },
      });
      if (taken) {
        throw new ConflictException(
          `Another store already uses the name "${newName}". Store names must be unique.`,
        );
      }
      return this.renameStore(store, newName!, updateDto);
    }

    Object.assign(store, updateDto);
    const updatedStore = await this.shopifyStoresRepository.save(store);

    // 🚀 If store was just activated, trigger catch-up sync
    if (wasInactive && updatedStore.isActive) {
      this.logger.log(`🔄 Store reactivated: ${updatedStore.internalName}. Triggering catch-up sync...`);
      
      // ⭐ FIXED: Actually call the sync service
      setImmediate(() => {
        this.syncService.syncStore(updatedStore.id).catch((error: any) => {
          this.logger.error(`❌ Catch-up sync failed for ${updatedStore.internalName}: ${error.message}`);
        });
      });
    }

    return updatedStore;
  }

  /**
   * Renames a store and carries every reference with it.
   *
   * `orders.storeId`, `tour_code_mappings.storeId` and the transport references
   * follow automatically — they are foreign keys declared ON UPDATE CASCADE
   * (see the AddReferentialIntegrity migration), so Postgres rewrites them in
   * this same transaction.
   *
   * `users.accessibleShopifyStores` does NOT, because it is a JSON array of
   * names rather than a foreign key, and no constraint can reach inside it. It
   * is rewritten here by hand. Were it missed, a travel agent would silently
   * lose access to the store the morning after a rename.
   */
  private async renameStore(
    store: ShopifyStore,
    newName: string,
    updateDto: UpdateShopifyStoreDto,
  ): Promise<ShopifyStore> {
    const oldName = store.internalName;

    return this.shopifyStoresRepository.manager.transaction(async (manager) => {
      // The rest of the form is saved in the same write. Renaming used to take
      // this path and return early, so a colour picked in the same dialog was
      // dropped without a word.
      Object.assign(store, updateDto);
      store.internalName = newName;
      const saved = await manager.save(ShopifyStore, store);

      // Rewrite the name inside every user's store-access list.
      //
      // Written as a correlated subquery rather than a lateral join on purpose:
      // jsonb_array_elements raises on a value that is not an array, and in a
      // join it runs for every user row before WHERE can filter any out — so a
      // single row holding 'null' or '{}' would fail the whole rename. In this
      // form the subquery only runs for rows WHERE already accepted, and both
      // of those tests are safe on any jsonb value.
      const touched: Array<{ id: string }> = await manager.query(
        `
        UPDATE "users"
           SET "accessibleShopifyStores" = (
             SELECT jsonb_agg(
                      CASE WHEN elem #>> '{}' = $1 THEN to_jsonb($2::text) ELSE elem END
                      ORDER BY ord
                    )
               FROM jsonb_array_elements("users"."accessibleShopifyStores")
                 WITH ORDINALITY AS t(elem, ord)
           )
         WHERE jsonb_typeof("accessibleShopifyStores") = 'array'
           AND "accessibleShopifyStores" ? $1
        RETURNING "id"
        `,
        [oldName, newName],
      );

      const usersTouched = Array.isArray(touched) ? touched.length : 0;
      this.logger.log(
        `✏️ Renamed store "${oldName}" → "${newName}". ` +
        `Orders and tour mappings followed via cascade; ${usersTouched} user access list(s) rewritten.`,
      );

      return saved;
    });
  }

  async toggleStatus(id: string): Promise<ShopifyStore> {
    const store = await this.findOne(id);
    const newStatus = store.status === StoreStatus.ACTIVE ? StoreStatus.INACTIVE : StoreStatus.ACTIVE;
    
    return this.update(id, { status: newStatus });
  }

  async findAll(): Promise<ShopifyStore[]> {
    return this.shopifyStoresRepository.find({
      order: { createdAt: 'ASC' },
    });
  }

  // Keep old method name for backward compatibility
  async findActive(): Promise<ShopifyStore[]> {
    return this.findActiveStores();
  }

  async findActiveStores(): Promise<ShopifyStore[]> {
    return this.shopifyStoresRepository.find({
      where: { status: StoreStatus.ACTIVE },
    });
  }

  async findOne(id: string): Promise<ShopifyStore> {
    const store = await this.shopifyStoresRepository.findOne({ where: { id } });
    if (!store) {
      // A plain Error here reached the client as a bare 500, which is how a
      // stale store id in an open tab looked identical to a server fault.
      throw new NotFoundException(`Store not found: ${id}`);
    }
    return store;
  }

  async findByDomain(shopifyDomain: string): Promise<ShopifyStore | null> {
    return this.shopifyStoresRepository.findOne({ where: { shopifyDomain } });
  }

  async findByInternalName(internalName: string): Promise<ShopifyStore | null> {
    return this.shopifyStoresRepository.findOne({ where: { internalName } });
  }

  async updateSyncTimestamp(id: string): Promise<void> {
    await this.shopifyStoresRepository.update(id, {
      lastSyncedAt: new Date(),
      lastOrderFetchedAt: new Date(),
    });
  }

  async markInitialSyncCompleted(id: string): Promise<void> {
    await this.shopifyStoresRepository.update(id, {
      initialSyncCompleted: true,
      lastSyncedAt: new Date(),
    });
  }

  async remove(id: string): Promise<void> {
    await this.shopifyStoresRepository.delete(id);
    this.logger.log(`🗑️ Store deleted: ${id}`);
  }

  async fetchAndCachePrimaryLocale(store: ShopifyStore): Promise<string | null> {
    if (store.primaryLocale) return store.primaryLocale;
    try {
      const url = `https://${store.shopifyDomain}/admin/api/${store.apiVersion}/shop.json?fields=primary_locale`;
      const res = await fetch(url, { headers: { 'X-Shopify-Access-Token': store.accessToken } });
      if (!res.ok) return null;
      const data: any = await res.json();
      const locale: string = data?.shop?.primary_locale;
      if (locale) {
        await this.shopifyStoresRepository.update(store.id, { primaryLocale: locale });
        store.primaryLocale = locale;
        this.logger.log(`Cached primaryLocale="${locale}" for store ${store.internalName}`);
      }
      return locale ?? null;
    } catch (err: any) {
      this.logger.warn(`Failed to fetch primaryLocale for ${store.internalName}: ${err?.message}`);
      return null;
    }
  }
}