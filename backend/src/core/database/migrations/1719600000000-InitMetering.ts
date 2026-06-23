import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M8 — per-tenant usage metering and AI budgets (FR-PLAT-2/3). `usage_counters`
 * holds running per-period totals (incremented via upsert); `ai_budgets` holds an
 * optional monthly token cap per org.
 */
export class InitMetering1719600000000 implements MigrationInterface {
  name = 'InitMetering1719600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "usage_counters" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "period" character varying NOT NULL,
        "metric" character varying NOT NULL,
        "value" bigint NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_usage_counters" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_usage_counters_org_period_metric"
         ON "usage_counters" ("org_id", "period", "metric")`,
    );

    await queryRunner.query(`
      CREATE TABLE "ai_budgets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "monthly_token_limit" bigint,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_budgets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ai_budgets_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_ai_budgets_org" ON "ai_budgets" ("org_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "ai_budgets"`);
    await queryRunner.query(`DROP TABLE "usage_counters"`);
  }
}
