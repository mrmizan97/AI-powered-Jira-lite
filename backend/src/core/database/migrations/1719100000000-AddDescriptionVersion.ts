import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M4 — optimistic concurrency for collaborative description editing
 * (SRS: FR-RT-5, ADR-4). A monotonically incremented version lets concurrent
 * editors detect a stale base and rebase, instead of silently clobbering.
 */
export class AddDescriptionVersion1719100000000 implements MigrationInterface {
  name = 'AddDescriptionVersion1719100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "issues" ADD COLUMN "description_version" integer NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "issues" DROP COLUMN "description_version"`,
    );
  }
}
