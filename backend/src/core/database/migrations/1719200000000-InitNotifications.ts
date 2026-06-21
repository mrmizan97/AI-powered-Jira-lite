import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M4 — notifications (SRS: FR-RT-6). Persisted per recipient; unique event_id
 * makes delivery idempotent (NFR-REL-2).
 */
export class InitNotifications1719200000000 implements MigrationInterface {
  name = 'InitNotifications1719200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "event_id" character varying NOT NULL,
        "org_id" uuid NOT NULL,
        "recipient_id" uuid NOT NULL,
        "actor_id" uuid,
        "type" character varying NOT NULL,
        "issue_id" uuid,
        "message" text NOT NULL,
        "read_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_notification_event_id" ON "notifications" ("event_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_org" ON "notifications" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_recipient" ON "notifications" ("recipient_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "notifications"`);
  }
}
