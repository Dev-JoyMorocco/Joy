import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets a store's badge colour be chosen in Admin instead of derived from its name.
 *
 * Nullable on purpose: null means "derive it from the name", which is what every
 * store did before this existed. Nothing changes visually until someone picks a
 * colour, and deriving stays the fallback for stores nobody has set.
 *
 * Settable colour also removes two quirks of deriving it: renaming a store no
 * longer changes its colour, and two stores can no longer land on the same one.
 */
export class AddStoreColor1794800002000 implements MigrationInterface {
  name = 'AddStoreColor1794800002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "shopify_stores"
        ADD COLUMN IF NOT EXISTS "color" character varying(20)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "shopify_stores" DROP COLUMN IF EXISTS "color"
    `);
  }
}
