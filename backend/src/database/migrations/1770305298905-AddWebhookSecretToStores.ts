import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class AddWebhookSecretToStores1770305298905 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        // Same reason as AddOrderHistory: `synchronize: true` already added these
        // columns on existing databases, and adding them twice throws. Each one is
        // added only when missing, so this is safe on both new and existing schemas.
        const addIfMissing = async (column: TableColumn) => {
            if (!(await queryRunner.hasColumn('shopify_stores', column.name))) {
                await queryRunner.addColumn('shopify_stores', column);
            }
        };

        // Add webhookSecret column
        await addIfMissing(new TableColumn({
            name: 'webhookSecret',
            type: 'varchar',
            isNullable: true,
        }));

        // Add lastSyncedAt column
        await addIfMissing(new TableColumn({
            name: 'lastSyncedAt',
            type: 'timestamp',
            isNullable: true,
        }));

        // Add lastOrderFetchedAt column
        await addIfMissing(new TableColumn({
            name: 'lastOrderFetchedAt',
            type: 'timestamp',
            isNullable: true,
        }));

        // Add initialSyncCompleted column
        await addIfMissing(new TableColumn({
            name: 'initialSyncCompleted',
            type: 'boolean',
            default: false,
        }));
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropColumn('shopify_stores', 'webhookSecret');
        await queryRunner.dropColumn('shopify_stores', 'lastSyncedAt');
        await queryRunner.dropColumn('shopify_stores', 'lastOrderFetchedAt');
        await queryRunner.dropColumn('shopify_stores', 'initialSyncCompleted');
    }
}
