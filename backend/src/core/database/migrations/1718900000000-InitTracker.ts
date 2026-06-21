import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M2 — core tracker schema (SRS: FR-CORE-1..7).
 * Projects (owned by a team), issues with the fixed workflow + a sparse float
 * position for board ordering, org-wide labels + an issue↔label join, comments,
 * and an append-only per-issue activity trail.
 *
 * Every table carries org_id and is indexed on it, so the tenant-scoped
 * repository can guard reads/writes structurally (NFR-SEC-1).
 */
export class InitTracker1718900000000 implements MigrationInterface {
  name = 'InitTracker1718900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "issue_status_enum" AS ENUM ('todo', 'in_progress', 'in_review', 'done')`,
    );
    await queryRunner.query(
      `CREATE TYPE "issue_priority_enum" AS ENUM ('low', 'medium', 'high', 'urgent')`,
    );

    await queryRunner.query(`
      CREATE TABLE "projects" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "team_id" uuid NOT NULL,
        "name" character varying NOT NULL,
        "key" character varying NOT NULL,
        "description" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_projects" PRIMARY KEY ("id"),
        CONSTRAINT "FK_projects_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_projects_team" FOREIGN KEY ("team_id")
          REFERENCES "teams" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_projects_org" ON "projects" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_projects_team" ON "projects" ("team_id")`,
    );
    // One project key per org (so cards read ENG-… unambiguously).
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_projects_org_key" ON "projects" ("org_id", "key")`,
    );

    await queryRunner.query(`
      CREATE TABLE "issues" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "project_id" uuid NOT NULL,
        "title" character varying NOT NULL,
        "description" text,
        "status" "issue_status_enum" NOT NULL DEFAULT 'todo',
        "priority" "issue_priority_enum" NOT NULL DEFAULT 'medium',
        "assignee_id" uuid,
        "due_date" TIMESTAMP WITH TIME ZONE,
        "position" double precision NOT NULL DEFAULT 0,
        "created_by_id" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_issues" PRIMARY KEY ("id"),
        CONSTRAINT "FK_issues_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_issues_project" FOREIGN KEY ("project_id")
          REFERENCES "projects" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_issues_org" ON "issues" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_issues_project" ON "issues" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_issues_assignee" ON "issues" ("assignee_id")`,
    );
    // Covers the board read: a project's column, ordered by position.
    await queryRunner.query(
      `CREATE INDEX "idx_issues_board" ON "issues" ("org_id", "project_id", "status", "position")`,
    );

    await queryRunner.query(`
      CREATE TABLE "labels" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "name" character varying NOT NULL,
        "color" character varying NOT NULL DEFAULT '#888888',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_labels" PRIMARY KEY ("id"),
        CONSTRAINT "FK_labels_org" FOREIGN KEY ("org_id")
          REFERENCES "organizations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_labels_org" ON "labels" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_labels_org_name" ON "labels" ("org_id", "name")`,
    );

    await queryRunner.query(`
      CREATE TABLE "issue_labels" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "issue_id" uuid NOT NULL,
        "label_id" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_issue_labels" PRIMARY KEY ("id"),
        CONSTRAINT "FK_issue_labels_issue" FOREIGN KEY ("issue_id")
          REFERENCES "issues" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_issue_labels_label" FOREIGN KEY ("label_id")
          REFERENCES "labels" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_issue_labels_org" ON "issue_labels" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_issue_labels_issue" ON "issue_labels" ("issue_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_issue_label" ON "issue_labels" ("issue_id", "label_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "comments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "issue_id" uuid NOT NULL,
        "author_id" uuid NOT NULL,
        "body" text NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_comments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_comments_issue" FOREIGN KEY ("issue_id")
          REFERENCES "issues" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_comments_org" ON "comments" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_comments_issue" ON "comments" ("issue_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "issue_activities" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "issue_id" uuid NOT NULL,
        "actor_id" uuid NOT NULL,
        "field" character varying NOT NULL,
        "old_value" text,
        "new_value" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_issue_activities" PRIMARY KEY ("id"),
        CONSTRAINT "FK_issue_activities_issue" FOREIGN KEY ("issue_id")
          REFERENCES "issues" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_issue_activities_org" ON "issue_activities" ("org_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_issue_activities_issue" ON "issue_activities" ("issue_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "issue_activities"`);
    await queryRunner.query(`DROP TABLE "comments"`);
    await queryRunner.query(`DROP TABLE "issue_labels"`);
    await queryRunner.query(`DROP TABLE "labels"`);
    await queryRunner.query(`DROP TABLE "issues"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP TYPE "issue_priority_enum"`);
    await queryRunner.query(`DROP TYPE "issue_status_enum"`);
  }
}
