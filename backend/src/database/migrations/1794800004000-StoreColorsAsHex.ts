import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Converts stored badge colours from palette names to hex codes.
 *
 * The colour was one of ten names ('amber', 'emerald'). Admin now offers a full
 * picker, so the column holds '#rrggbb' and any colour is allowed. The rows
 * written under the old scheme are rewritten here to the exact hex each name
 * stood for, so nobody's badge changes colour.
 *
 * Anything already hex, and anything null, is left alone. A value that is
 * neither is set to null, which means "derive it from the store name" — the
 * same thing it would have fallen back to when it failed to match a palette
 * entry.
 */
export class StoreColorsAsHex1794800004000 implements MigrationInterface {
  name = 'StoreColorsAsHex1794800004000';

  private static readonly NAMES: Record<string, string> = {
    sky: '#0ea5e9',
    cyan: '#06b6d4',
    emerald: '#10b981',
    lime: '#84cc16',
    amber: '#f59e0b',
    orange: '#f97316',
    rose: '#f43f5e',
    fuchsia: '#d946ef',
    violet: '#8b5cf6',
    slate: '#64748b',
  };

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('shopify_stores', 'color'))) return;

    for (const [name, hex] of Object.entries(StoreColorsAsHex1794800004000.NAMES)) {
      await queryRunner.query(
        `UPDATE "shopify_stores" SET "color" = $1 WHERE lower("color") = $2`,
        [hex, name],
      );
    }

    // Normalise anything already hex, and clear what is neither.
    await queryRunner.query(`
      UPDATE "shopify_stores"
         SET "color" = CASE
               WHEN "color" ~* '^#[0-9a-f]{6}$' THEN lower("color")
               ELSE NULL
             END
       WHERE "color" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('shopify_stores', 'color'))) return;

    for (const [name, hex] of Object.entries(StoreColorsAsHex1794800004000.NAMES)) {
      await queryRunner.query(
        `UPDATE "shopify_stores" SET "color" = $1 WHERE lower("color") = $2`,
        [name, hex],
      );
    }

    // Colours with no name in the old palette cannot be represented; they go
    // back to being derived from the store name.
    await queryRunner.query(
      `UPDATE "shopify_stores" SET "color" = NULL WHERE "color" LIKE '#%'`,
    );
  }
}
