import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M5 — per-tenant AI provider configuration (bring-your-own-key). Tenant-scoped
 * via org_id, one row per org; the API key is stored encrypted at rest.
 */
export class InitAiProviderConfig1719300000000 implements MigrationInterface {
  name = 'InitAiProviderConfig1719300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "llm_provider_enum" AS ENUM ('anthropic', 'gemini', 'openai_compatible')`,
    );
    await queryRunner.query(`
      CREATE TABLE "ai_provider_configs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "provider" "llm_provider_enum" NOT NULL,
        "api_key_cipher" text NOT NULL,
        "model" character varying,
        "base_url" character varying,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_provider_configs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ai_provider_configs_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_ai_provider_config_org" ON "ai_provider_configs" ("org_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "ai_provider_configs"`);
    await queryRunner.query(`DROP TYPE "llm_provider_enum"`);
  }
}
