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
import { LlmProvider } from '../../ai/llm/provider.enum';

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

  // --- AI / LLM (M5) ---
  /**
   * Secret used to encrypt tenant-supplied provider API keys at rest
   * (AES-256-GCM, key derived via SHA-256). MUST be set to a long random value
   * in any real deployment — the dev default is intentionally weak.
   */
  @IsString()
  @IsOptional()
  APP_ENCRYPTION_KEY = 'dev-insecure-encryption-key-change-me';

  /**
   * Optional global fallback provider, used when an org hasn't configured its
   * own. Leave unset to require every org to bring its own key.
   */
  @IsEnum(LlmProvider)
  @IsOptional()
  LLM_PROVIDER?: LlmProvider;

  /** Optional model override for the global fallback (else the adapter default). */
  @IsString()
  @IsOptional()
  LLM_DEFAULT_MODEL = '';

  /** Global fallback keys — only the one matching LLM_PROVIDER is used. */
  @IsString()
  @IsOptional()
  ANTHROPIC_API_KEY = '';

  @IsString()
  @IsOptional()
  GEMINI_API_KEY = '';

  @IsString()
  @IsOptional()
  OPENAI_API_KEY = '';

  /** Base URL for the OpenAI-compatible fallback (OpenAI, Groq, Ollama, …). */
  @IsString()
  @IsOptional()
  OPENAI_BASE_URL = 'https://api.openai.com/v1';

  // --- RAG embeddings (M6) ---
  /**
   * App-level embeddings (not per-tenant): the pgvector column has a single fixed
   * dimension shared across tenants, so the embedding model is an operator choice.
   * Unset disables RAG ingestion/retrieval gracefully. OpenAI-compatible shape.
   */
  @IsString()
  @IsOptional()
  EMBEDDING_API_KEY = '';

  @IsString()
  @IsOptional()
  EMBEDDING_BASE_URL = 'https://api.openai.com/v1';

  /** Must be a 1536-dim model to match the embedding_chunk vector column. */
  @IsString()
  @IsOptional()
  EMBEDDING_MODEL = 'text-embedding-3-small';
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
