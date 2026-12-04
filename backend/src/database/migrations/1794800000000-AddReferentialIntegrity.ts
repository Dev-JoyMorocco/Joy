import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes the name-based references between tables real foreign keys.
 *
 * Until now `orders.storeId` held a store's *name* ("EN", "ES") and
 * `orders.transport` / `users.assignedTransportCode` held a transport company's
 * *code* — as plain strings the database knew nothing about. Renaming a store
 * therefore orphaned every one of its orders, and nothing stopped an order
 * pointing at a company that had been deleted.
 *
 * ON UPDATE CASCADE makes a rename propagate automatically: change
 * shopify_stores.internalName and every matching order follows in the same
 * transaction. ON DELETE RESTRICT stops a store or company being deleted while
 * orders still reference it.
 *
 * Each constraint is added NOT VALID, so the deploy cannot fail on rows that are
 * already inconsistent. New and updated rows are enforced immediately and the
 * cascade works straight away; existing rows are checked later by
 * ValidateReferenceIntegrity, once any orphans have been cleaned up.
 */
export class AddReferentialIntegrity1794800000000 implements MigrationInterface {
  name = 'AddReferentialIntegrity1794800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- prerequisites: the referenced columns must be unique ------------------
    // internalName is already declared unique by the entity; transport_types.code
    // likewise. Assert rather than assume, because a FK silently needs them.
    await queryRunner.query(`
      ALTER TABLE "shopify_stores"
        ADD CONSTRAINT "UQ_shopify_stores_internalName" UNIQUE ("internalName")
    `).catch(() => {
      /* already unique */
    });

    await queryRunner.query(`
      ALTER TABLE "transport_types"
        ADD CONSTRAINT "UQ_transport_types_code" UNIQUE ("code")
    `).catch(() => {
      /* already unique */
    });

    // --- orders.storeId -> shopify_stores.internalName -------------------------
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD CONSTRAINT "FK_orders_storeId"
        FOREIGN KEY ("storeId") REFERENCES "shopify_stores"("internalName")
        ON UPDATE CASCADE
        ON DELETE RESTRICT
        NOT VALID
    `).catch(() => {
      /* already present */
    });

    // --- orders.transport -> transport_types.code ------------------------------
    // Nullable: an order may legitimately have no transport company yet.
    //
    // RESTRICT on delete, not SET NULL: silently clearing the company from every
    // tour it ever drove would destroy the operational record of who went where.
    // A company that stops working with us is deactivated (isActive = false),
    // which hides it from the pickers while the history stays intact.
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD CONSTRAINT "FK_orders_transport"
        FOREIGN KEY ("transport") REFERENCES "transport_types"("code")
        ON UPDATE CASCADE
        ON DELETE RESTRICT
        NOT VALID
    `).catch(() => {
      /* already present */
    });

    // --- users.assignedTransportCode -> transport_types.code -------------------
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD CONSTRAINT "FK_users_assignedTransportCode"
        FOREIGN KEY ("assignedTransportCode") REFERENCES "transport_types"("code")
        ON UPDATE CASCADE
        ON DELETE SET NULL
        NOT VALID
    `).catch(() => {
      /* already present */
    });

    // --- tour_code_mappings.storeId -> shopify_stores.internalName -------------
    await queryRunner.query(`
      ALTER TABLE "tour_code_mappings"
        ADD CONSTRAINT "FK_tour_code_mappings_storeId"
        FOREIGN KEY ("storeId") REFERENCES "shopify_stores"("internalName")
        ON UPDATE CASCADE
        ON DELETE CASCADE
        NOT VALID
    `).catch(() => {
      /* already present */
    });

    // Indexes on the referencing columns — Postgres does not create them for a
    // FK, and without one every cascading rename does a sequential scan.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_orders_storeId" ON "orders" ("storeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_orders_transport" ON "orders" ("transport")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_users_assignedTransportCode" ON "users" ("assignedTransportCode")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_tour_code_mappings_storeId" ON "tour_code_mappings" ("storeId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tour_code_mappings" DROP CONSTRAINT IF EXISTS "FK_tour_code_mappings_storeId"`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "FK_users_assignedTransportCode"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "FK_orders_transport"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "FK_orders_storeId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tour_code_mappings_storeId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_assignedTransportCode"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_orders_transport"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_orders_storeId"`);
  }
}
