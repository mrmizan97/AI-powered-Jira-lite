import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './data-source.options';

/**
 * Wires TypeORM into Nest. Connection options are built from the live
 * environment with the very same builder the migration CLI uses, so runtime and
 * migrations can never drift — they read the same DB_* variables at the same
 * moment (app boot). ConfigModule has already loaded .env and validated the env
 * by the time this factory runs, so reading process.env directly is safe and,
 * unlike a snapshotted ConfigService value, honours any override made before the
 * app starts (which is exactly what the Testcontainers e2e relies on).
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        ...buildDataSourceOptions(process.env),
        autoLoadEntities: true,
      }),
    }),
  ],
})
export class DatabaseModule {}
