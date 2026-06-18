import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './data-source.options';

/**
 * Wires TypeORM into Nest. Connection options come from the same builder the
 * CLI uses, so runtime and migrations never drift.
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...buildDataSourceOptions({
          DB_HOST: config.get<string>('DB_HOST'),
          DB_PORT: String(config.get<number>('DB_PORT')),
          DB_USERNAME: config.get<string>('DB_USERNAME'),
          DB_PASSWORD: config.get<string>('DB_PASSWORD'),
          DB_NAME: config.get<string>('DB_NAME'),
          DB_LOGGING: String(config.get<boolean>('DB_LOGGING')),
        } as NodeJS.ProcessEnv),
        autoLoadEntities: true,
      }),
    }),
  ],
})
export class DatabaseModule {}
