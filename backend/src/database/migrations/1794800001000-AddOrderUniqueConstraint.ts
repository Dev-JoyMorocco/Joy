import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes it impossible to file the same Shopify line item twice.
 *
 * One `orders` row is one Shopify *line item*, so the natural key is
 * (shopifyOrderId, lineItemIndex). Until now that pair carried only a plain
 * index, and the application-level check ran several seconds before the insert —
 * long enough for a retried webhook to pass the same check and write a second
 * copy. A unique index closes that window for good, because the guarantee is the
 * database's and does not depend on timing.
 *
 * THIS MIGRATION WILL FAIL IF DUPLICATES ALREADY EXIST. That is deliberate: a
 * migration that quietly skipped would leave everyone believing they are
 * protected when they are not. Clear them first — `GET /orders/duplicates` to
 * review, `DELETE /orders/duplicates` to remove — then deploy.
 *
 * It deletes nothing itself. Choosing which copy of a duplicated booking to keep
 * is an operational decision, not something a migration should make at 3am:
 * staff may have edited the newer copy, which is the one the cleanup tool drops.
 */
export class AddOrderUniqueConstraint1794800001000 implements MigrationInterface {
  name = 'AddOrderUniqueConstraint1794800001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const dupes: Array<{ shopifyOrderId: string; lineItemIndex: number; copies: string }> =
      await queryRunner.query(`
        SELECT "shopifyOrderId", "lineItemIndex", COUNT(*)::text AS copies
          FROM "orders"
         GROUP BY "shopifyOrderId", "lineItemIndex"
        HAVING COUNT(*) > 1
         ORDER BY COUNT(*) DESC
         LIMIT 20
      `);

    if (dupes.length > 0) {
      const sample = dupes
        .map((d) => `  order ${d.shopifyOrderId} line ${d.lineItemIndex} — ${d.copies} copies`)
        .join('\n');
      throw new Error(
        `Cannot add the unique constraint: duplicate orders exist.\n\n` +
          `${sample}\n\n` +
          `Review them with GET /orders/duplicates and remove them with ` +
          `DELETE /orders/duplicates (Owner only), then deploy again. ` +
          `Check the list before deleting — the cleanup keeps the OLDEST copy, ` +
          `which may not be the one staff edited.`,
      );
    }

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_orders_shopifyOrderId_lineItemIndex"
        ON "orders" ("shopifyOrderId", "lineItemIndex")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_orders_shopifyOrderId_lineItemIndex"`,
    );
  }
}
