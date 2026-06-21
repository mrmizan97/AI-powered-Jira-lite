import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M3 — platform audit log (SRS: FR-PLAT-4). Append-only; org_id is nullable so
 * system-level events can be recorded. The unique event_id makes audit writes
 * idempotent, so the queue can retry them safely (NFR-REL-2).
 */
export class InitAudit1719000000000 implements MigrationInterface {
  name = 'InitAudit1719000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "event_id" character varying NOT NULL,
        "org_id" uuid,
        "actor_id" uuid,
        "action" character varying NOT NULL,
        "target_type" character varying,
        "target_id" character varying,
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_log" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_audit_event_id" ON "audit_log" ("event_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_org" ON "audit_log" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_action" ON "audit_log" ("action")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_created_at" ON "audit_log" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_log"`);
  }
}
