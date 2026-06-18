import { DataSourceOptions } from 'typeorm';

/**
 * Single source of truth for TypeORM connection options, shared by the Nest
 * runtime (DatabaseModule) and the TypeORM CLI (data-source.ts for migrations).
 *
 * synchronize is ALWAYS off — schema changes go through migrations only
 * (SRS: FR-API-4 / NFR — no auto-sync).
 */
export function buildDataSourceOptions(
  env: NodeJS.ProcessEnv = process.env,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST ?? 'localhost',
    port: parseInt(env.DB_PORT ?? '5432', 10),
    username: env.DB_USERNAME ?? 'flowboard',
    password: env.DB_PASSWORD ?? 'flowboard',
    database: env.DB_NAME ?? 'flowboard',
    synchronize: false,
    logging: env.DB_LOGGING === 'true',
    entities: [__dirname + '/../../**/*.entity{.ts,.js}'],
    migrations: [__dirname + '/migrations/*{.ts,.js}'],
    migrationsTableName: 'migrations',
  };
}
