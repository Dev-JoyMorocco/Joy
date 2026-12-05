import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes renaming a store actually work.
 *
 * AddReferentialIntegrity added `FK_orders_storeId` with ON UPDATE CASCADE, but
 * it was not the only foreign key on that column. `Order.store` declares a
 * plain `@ManyToOne` to ShopifyStore, and the schema was originally built by
 * TypeORM's synchronize, which turned that declaration into a foreign key of
 * its own — named `FK_<hash>`, and ON UPDATE NO ACTION, because the relation
 * never said otherwise.
 *
 * So `orders.storeId` carried two foreign keys to the same column. Renaming a
 * store fired both: the older one checks first and sees orders still pointing
 * at the old name, because the cascade that would have moved them belongs to
 * the other constraint and has not run yet. The rename failed with
 *
 *     Key (internalName)=(SA) is still referenced from table "orders".
 *
 * which reads as "clean up the orders first" and cannot be acted on — the
 * orders are supposed to follow the rename, that is the entire point.
 *
 * This drops every foreign key on the referencing columns that does not cascade
 * on update, then makes sure the cascading one is present. The entity now says
 * createForeignKeyConstraints: false, matching how `orders.transport` and
 * `users.assignedTransportCode` were already declared, so the migrations are
 * the single place these constraints come from and a stray synchronize cannot
 * reintroduce the duplicate.
 */
export class DropNonCascadingStoreFk1794800003000 implements MigrationInterface {
  name = 'DropNonCascadingStoreFk1794800003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Drop by shape, not by name: the constraint synchronize created is named
    // after a hash we cannot predict and which differs between environments.
    await queryRunner.query(`
      DO $$
      DECLARE
        target record;
        fk record;
      BEGIN
        FOR target IN
          SELECT * FROM (VALUES
            ('orders',             'storeId'),
            ('orders',             'transport'),
            ('tour_code_mappings', 'storeId'),
            ('users',              'assignedTransportCode')
          ) AS t(tbl, col)
        LOOP
          IF to_regclass(format('%I', target.tbl)) IS NULL THEN
            CONTINUE;
          END IF;

          FOR fk IN
            SELECT con.conname
              FROM pg_constraint con
              JOIN pg_class rel ON rel.oid = con.conrelid
             WHERE con.contype = 'f'
               AND rel.oid = to_regclass(format('%I', target.tbl))
               AND con.confupdtype <> 'c'          -- 'c' = ON UPDATE CASCADE
               -- Single-column key on target.col. Matched with unnest rather
               -- than conkey[1]: conkey is an int2vector, whose lower bound is
               -- 0, so subscript 1 silently reads the second column and the
               -- constraint would never be found.
               AND array_length(con.conkey::smallint[], 1) = 1
               AND EXISTS (
                     SELECT 1
                       FROM unnest(con.conkey::smallint[]) AS k(attnum)
                       JOIN pg_attribute att
                         ON att.attrelid = rel.oid
                        AND att.attnum = k.attnum
                      WHERE att.attname = target.col
                   )
          LOOP
            EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', target.tbl, fk.conname);
            RAISE NOTICE 'Dropped non-cascading FK % on %.%', fk.conname, target.tbl, target.col;
          END LOOP;
        END LOOP;
      END $$;
    `);

    // Then guarantee the cascading constraints exist. AddReferentialIntegrity
    // wrapped each ADD CONSTRAINT in .catch(() => {}), which cannot recover a
    // transaction Postgres has already aborted — so had one statement failed,
    // the rest would have been skipped silently and the migration still marked
    // as run. Re-assert all four rather than trust that.
    await queryRunner.query(`
      DO $$
      DECLARE target record;
      BEGIN
        FOR target IN
          SELECT * FROM (VALUES
            ('orders',             'storeId',               'shopify_stores', 'internalName', 'FK_orders_storeId',             'RESTRICT'),
            ('orders',             'transport',             'transport_types', 'code',        'FK_orders_transport',           'RESTRICT'),
            ('tour_code_mappings', 'storeId',               'shopify_stores', 'internalName', 'FK_tour_code_mappings_storeId', 'CASCADE'),
            ('users',              'assignedTransportCode', 'transport_types', 'code',        'FK_users_assignedTransportCode', 'SET NULL')
          ) AS t(tbl, col, ref_tbl, ref_col, fk_name, on_delete)
        LOOP
          IF to_regclass(format('%I', target.tbl)) IS NULL
             OR to_regclass(format('%I', target.ref_tbl)) IS NULL THEN
            CONTINUE;
          END IF;

          IF EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = target.fk_name
               AND conrelid = to_regclass(format('%I', target.tbl))
          ) THEN
            CONTINUE;
          END IF;

          EXECUTE format(
            'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) '
            || 'REFERENCES %I(%I) ON UPDATE CASCADE ON DELETE %s NOT VALID',
            target.tbl, target.fk_name, target.col,
            target.ref_tbl, target.ref_col, target.on_delete
          );
          RAISE NOTICE 'Recreated missing FK % on %.%', target.fk_name, target.tbl, target.col;
        END LOOP;
      END $$;
    `);

    // Validate them. Every constraint above was added NOT VALID so the deploy
    // could not fail on rows that were already inconsistent — which means
    // Postgres enforces them on new and updated rows but has never checked the
    // history. The production data has no orphans in any of the four columns,
    // so validating costs one scan and makes the constraints mean what they
    // say for every row, not just future ones.
    //
    // Each sits in its own PL/pgSQL EXCEPTION block, which is a real
    // subtransaction: on a database that does have orphans the constraint
    // simply stays NOT VALID and the deploy continues. That is the difference
    // from AddReferentialIntegrity's .catch(() => {}), which cannot recover a
    // transaction Postgres has already aborted — there, one failure would have
    // skipped every later statement while still marking the migration as run.
    const validate: Array<[string, string]> = [
      ['orders', 'FK_orders_storeId'],
      ['orders', 'FK_orders_transport'],
      ['tour_code_mappings', 'FK_tour_code_mappings_storeId'],
      ['users', 'FK_users_assignedTransportCode'],
    ];

    for (const [table, constraint] of validate) {
      await queryRunner.query(`
        DO $$
        BEGIN
          ALTER TABLE "${table}" VALIDATE CONSTRAINT "${constraint}";
        EXCEPTION WHEN others THEN
          RAISE NOTICE '${constraint} left NOT VALID: %', SQLERRM;
        END $$;
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Deliberately does not put the non-cascading duplicates back: they were a
    // defect, and recreating them would break renaming again.
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "FK_orders_storeId"`,
    );
  }
}
