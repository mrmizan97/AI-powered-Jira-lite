import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './data-source.options';

// Used by the TypeORM CLI (migration:generate / migration:run).
loadEnv();

export default new DataSource(buildDataSourceOptions());
