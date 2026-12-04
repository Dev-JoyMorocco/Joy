import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';

export const getDatabaseConfig = (
  configService: ConfigService,
): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: configService.get('DB_HOST'),
  port: configService.get('DB_PORT'),
  username: configService.get('DB_USERNAME'),
  password: configService.get('DB_PASSWORD'),
  database: configService.get('DB_DATABASE'),
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],

  // Schema is owned by migrations, never by the running app.
  //
  // `synchronize` silently reshapes live tables to match the entities on every
  // boot — no review, no history, no way back. It is opt-in for local work only
  // (DB_SYNCHRONIZE=true) and can never be switched on in production.
  synchronize:
    configService.get<string>('DB_SYNCHRONIZE') === 'true' &&
    configService.get<string>('NODE_ENV') !== 'production',

  // Pending migrations are applied at startup, so a deploy and its schema
  // change land together.
  migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
  migrationsRun: true,
  migrationsTableName: 'migrations',

  logging: false,
  autoLoadEntities: true,
});
