import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M7 — agent action audit log (FR-AI-4.4). One row per tool attempt by the
 * RBAC-aware agent, including denied attempts, so the trail records what the
 * agent tried as well as what it did. Tenant-scoped via org_id.
 */
export class InitAgentActions1719500000000 implements MigrationInterface {
  name = 'InitAgentActions1719500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "agent_actions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "run_id" uuid NOT NULL,
        "step" integer NOT NULL,
        "tool" character varying NOT NULL,
        "input" jsonb,
        "output" text,
        "status" character varying NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_actions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_agent_actions_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_agent_actions_org_run"
         ON "agent_actions" ("org_id", "run_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_agent_actions_org_id"
         ON "agent_actions" ("org_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "agent_actions"`);
  }
}
