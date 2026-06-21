import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

/**
 * What a process does. `all` (the default) both serves HTTP and runs the queue
 * processors — handy for dev and small deploys. Split into `api` + `worker` to
 * scale them independently (see worker.ts and the compose worker service).
 */
export enum AppRole {
  All = 'all',
  Api = 'api',
  Worker = 'worker',
}

const toBool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true;

/**
 * Strongly-typed, validated environment. The app fails fast at boot if any
 * required variable is missing or malformed (SRS: FR-config, fail-fast).
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  @IsOptional()
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(65535)
  PORT = 3001;

  @IsString()
  DB_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(65535)
  DB_PORT = 5432;

  @IsString()
  DB_USERNAME!: string;

  @IsString()
  DB_PASSWORD!: string;

  @IsString()
  DB_NAME!: string;

  @IsBoolean()
  @Transform(toBool)
  DB_SYNCHRONIZE = false;

  @IsBoolean()
  @Transform(toBool)
  DB_LOGGING = false;

  @IsString()
  @IsOptional()
  LOG_LEVEL = 'info';

  /** Comma-separated list of allowed browser origins for CORS. */
  @IsString()
  @IsOptional()
  CORS_ORIGIN = 'http://localhost:3000';

  // --- Auth / JWT (M1) ---
  @IsString()
  JWT_ACCESS_SECRET!: string;

  @IsString()
  JWT_REFRESH_SECRET!: string;

  /** Access-token lifetime (e.g. 15m, 900s). Short-lived by design. */
  @IsString()
  @IsOptional()
  JWT_ACCESS_TTL = '15m';

  /** Refresh-token lifetime (e.g. 7d). Rotated on every use. */
  @IsString()
  @IsOptional()
  JWT_REFRESH_TTL = '7d';

  // --- Redis / queue (M3) ---
  @IsString()
  @IsOptional()
  REDIS_HOST = 'localhost';

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(65535)
  REDIS_PORT = 6379;

  /** Optional Redis auth (empty for a local, password-less Redis). */
  @IsString()
  @IsOptional()
  REDIS_PASSWORD = '';

  /** Whether this process serves HTTP, runs the queue, or both. */
  @IsEnum(AppRole)
  @IsOptional()
  APP_ROLE: AppRole = AppRole.All;
}

export function validateEnv(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${errors
        .map((e) => `  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
        .join('\n')}`,
    );
  }
  return validated;
}
