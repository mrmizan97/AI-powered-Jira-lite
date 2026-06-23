/* eslint-disable no-console */
/**
 * Demo data seeder for Flowboard.
 *
 * Generates a realistic, presentation-ready dataset: several organizations
 * (tenants), each with an Owner, multiple Admins and Members, teams (with a
 * little hierarchy), projects, org-wide labels, and a populated Kanban board of
 * issues — spread across every status and priority, assigned, due-dated,
 * labelled, and commented.
 *
 * It is IDEMPOTENT: every run first wipes any data belonging to the demo orgs
 * (matched by their fixed slugs) and the demo users (matched by their email
 * domains), then recreates everything from scratch. Running it twice yields the
 * same dataset — safe to re-run before a demo.
 *
 *   npm run seed
 *
 * Honours the same DB env vars as the app (DB_HOST, DB_PORT, ...). It talks to
 * the database directly via the shared DataSource — the API does not need to be
 * running.
 */
import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource, EntityManager, In } from 'typeorm';
import { buildDataSourceOptions } from './data-source.options';
import { hashPassword } from '../auth/crypto.util';
import { Role } from '../rbac/role.enum';
import { IssueStatus, STATUS_ORDER } from '../../tracker/issue-status.enum';
import { IssuePriority } from '../../tracker/issue-priority.enum';

import { Organization } from '../../identity/entities/organization.entity';
import { User } from '../../identity/entities/user.entity';
import { Membership } from '../../identity/entities/membership.entity';
import { Team } from '../../identity/entities/team.entity';
import { TeamMember } from '../../identity/entities/team-member.entity';
import { Project } from '../../tracker/entities/project.entity';
import { Label } from '../../tracker/entities/label.entity';
import { Issue } from '../../tracker/entities/issue.entity';
import { IssueLabel } from '../../tracker/entities/issue-label.entity';
import { Comment } from '../../tracker/entities/comment.entity';
import { Activity } from '../../tracker/entities/activity.entity';
import { Invite } from '../../identity/entities/invite.entity';
import { Notification } from '../../realtime/notifications/entities/notification.entity';
import { AuditLog } from '../../platform/audit/entities/audit-log.entity';
import { RefreshToken } from '../../core/auth/entities/refresh-token.entity';

loadEnv();

/** One shared password for every demo account — printed in the summary. */
const DEMO_PASSWORD = 'Passw0rd!';

const POSITION_GAP = 1024;

// ---------------------------------------------------------------------------
// Demo blueprint
// ---------------------------------------------------------------------------

type PersonSpec = { name: string; email: string };
type ProjectSpec = {
  name: string;
  key: string;
  team: string;
  description: string;
};
type OrgSpec = {
  name: string;
  slug: string;
  owner: PersonSpec;
  admins: PersonSpec[];
  members: PersonSpec[];
  /** team name -> optional parent team name */
  teams: { name: string; parent?: string }[];
  projects: ProjectSpec[];
};

const LABELS: { name: string; color: string }[] = [
  { name: 'bug', color: '#e74c3c' },
  { name: 'feature', color: '#2ecc71' },
  { name: 'enhancement', color: '#3498db' },
  { name: 'backend', color: '#9b59b6' },
  { name: 'frontend', color: '#f39c12' },
  { name: 'design', color: '#e84393' },
  { name: 'tech-debt', color: '#7f8c8d' },
  { name: 'urgent', color: '#c0392b' },
  { name: 'docs', color: '#16a085' },
];

const ORGS: OrgSpec[] = [
  {
    name: 'Northwind Labs',
    slug: 'northwind-labs',
    owner: { name: 'Olivia Stone', email: 'olivia@northwind.demo' },
    admins: [
      { name: 'Aaron Pike', email: 'aaron@northwind.demo' },
      { name: 'Adaeze Obi', email: 'adaeze@northwind.demo' },
    ],
    members: [
      { name: 'Mei Lin', email: 'mei@northwind.demo' },
      { name: 'Marco Diaz', email: 'marco@northwind.demo' },
      { name: 'Maya Patel', email: 'maya@northwind.demo' },
    ],
    teams: [
      { name: 'Engineering' },
      { name: 'Platform', parent: 'Engineering' },
      { name: 'Design' },
    ],
    projects: [
      { name: 'Apollo Web', key: 'APO', team: 'Engineering', description: 'Customer-facing web app rebuild.' },
      { name: 'Mobile App', key: 'MOB', team: 'Platform', description: 'iOS/Android client on the shared platform SDK.' },
      { name: 'Design System', key: 'DS', team: 'Design', description: 'Shared component library and tokens.' },
    ],
  },
  {
    name: 'Acme Robotics',
    slug: 'acme-robotics',
    owner: { name: 'Victor Cole', email: 'victor@acme.demo' },
    admins: [
      { name: 'Alice Wong', email: 'alice@acme.demo' },
      { name: 'Ahmed Khan', email: 'ahmed@acme.demo' },
    ],
    members: [
      { name: 'Nina Roy', email: 'nina@acme.demo' },
      { name: 'Noah Berg', email: 'noah@acme.demo' },
      { name: 'Priya Nair', email: 'priya@acme.demo' },
      { name: 'Tom Ito', email: 'tom@acme.demo' },
    ],
    teams: [
      { name: 'Hardware' },
      { name: 'Firmware', parent: 'Hardware' },
      { name: 'QA' },
    ],
    projects: [
      { name: 'Arm Controller', key: 'ARM', team: 'Firmware', description: 'Motion control firmware for the robotic arm.' },
      { name: 'Vision Stack', key: 'VIS', team: 'Hardware', description: 'Camera pipeline and object detection.' },
      { name: 'Test Harness', key: 'QA', team: 'QA', description: 'Automated rig for regression testing.' },
    ],
  },
  {
    name: 'Globex Studios',
    slug: 'globex-studios',
    owner: { name: 'Grace Hopper', email: 'grace@globex.demo' },
    admins: [
      { name: 'Gabriel Sol', email: 'gabriel@globex.demo' },
      { name: 'Gina Marsh', email: 'gina@globex.demo' },
    ],
    members: [
      { name: 'Leo Park', email: 'leo@globex.demo' },
      { name: 'Lucia Romero', email: 'lucia@globex.demo' },
      { name: 'Karl Vogt', email: 'karl@globex.demo' },
    ],
    teams: [{ name: 'Game Dev' }, { name: 'Art' }, { name: 'Audio' }],
    projects: [
      { name: 'Star Quest', key: 'SQ', team: 'Game Dev', description: 'Flagship space-exploration RPG.' },
      { name: 'Asset Pipeline', key: 'ART', team: 'Art', description: 'Tooling to ingest and optimize art assets.' },
    ],
  },
];

/** Title templates used to populate each board, cycled per project. */
const ISSUE_TITLES = [
  'Set up CI pipeline',
  'Fix flaky integration test',
  'Add pagination to list endpoint',
  'Refactor auth middleware',
  'Improve error messages on 4xx',
  'Write onboarding docs',
  'Optimize slow board query',
  'Handle empty-state on dashboard',
  'Add rate limiting to public API',
  'Migrate legacy config format',
  'Polish drag-and-drop animation',
  'Investigate memory leak in worker',
  'Add dark mode toggle',
  'Wire up email notifications',
  'Cache expensive aggregation',
];

const COMMENT_BODIES = [
  'Picked this up — should have a PR by EOD.',
  'Blocked on the API change, will revisit tomorrow.',
  'Nice, this looks much cleaner now.',
  'Can we add a test that covers the edge case?',
  'Reproduced locally; root cause is the stale cache.',
  'Bumping priority — customer is waiting on this.',
  'Done. Deployed to staging for a quick look.',
];

// status distribution across a 9-card board: 3 todo, 2 in-progress, 2 in-review, 2 done
const STATUS_PLAN: IssueStatus[] = [
  IssueStatus.Todo,
  IssueStatus.Todo,
  IssueStatus.Todo,
  IssueStatus.InProgress,
  IssueStatus.InProgress,
  IssueStatus.InReview,
  IssueStatus.InReview,
  IssueStatus.Done,
  IssueStatus.Done,
];

const PRIORITY_CYCLE: IssuePriority[] = [
  IssuePriority.Low,
  IssuePriority.Medium,
  IssuePriority.High,
  IssuePriority.Urgent,
  IssuePriority.Medium,
];

const ALL_DEMO_SLUGS = ORGS.map((o) => o.slug);
const DEMO_EMAIL_DOMAINS = ['@northwind.demo', '@acme.demo', '@globex.demo'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Deterministic "now + n days" so re-runs are stable-ish within a day. */
function daysFromNow(n: number): Date {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
}

async function purgeDemoData(m: EntityManager): Promise<void> {
  const orgs = await m.find(Organization, { where: { slug: In(ALL_DEMO_SLUGS) } });
  const orgIds = orgs.map((o) => o.id);

  if (orgIds.length) {
    // Children first, then parents. Every tenant table carries org_id.
    for (const Entity of [
      Comment,
      IssueLabel,
      Activity,
      Issue,
      Label,
      Project,
      TeamMember,
      Team,
      Notification,
      AuditLog,
      Invite,
      RefreshToken,
      Membership,
    ]) {
      await m.delete(Entity, { orgId: In(orgIds) });
    }
    await m.delete(Organization, { id: In(orgIds) });
  }

  // Demo users are global; remove any left over by email domain.
  const users = await m
    .createQueryBuilder(User, 'u')
    .where(
      DEMO_EMAIL_DOMAINS.map((_, i) => `u.email LIKE :d${i}`).join(' OR '),
      Object.fromEntries(DEMO_EMAIL_DOMAINS.map((d, i) => [`d${i}`, `%${d}`])),
    )
    .getMany();
  if (users.length) {
    await m.delete(RefreshToken, { userId: In(users.map((u) => u.id)) });
    await m.delete(User, { id: In(users.map((u) => u.id)) });
  }
}

async function seed(m: EntityManager): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  let totalIssues = 0;
  let totalComments = 0;

  for (const orgSpec of ORGS) {
    const org = await m.save(
      m.create(Organization, { name: orgSpec.name, slug: orgSpec.slug }),
    );

    // --- people: owner, admins, members (user + membership) ---
    const people: { spec: PersonSpec; role: Role; user: User; membership: Membership }[] = [];

    async function addPerson(spec: PersonSpec, role: Role) {
      const user = await m.save(
        m.create(User, { email: spec.email, name: spec.name, passwordHash }),
      );
      const membership = await m.save(
        m.create(Membership, { orgId: org.id, userId: user.id, role }),
      );
      people.push({ spec, role, user, membership });
      return { user, membership };
    }

    await addPerson(orgSpec.owner, Role.Owner);
    for (const a of orgSpec.admins) await addPerson(a, Role.Admin);
    for (const mem of orgSpec.members) await addPerson(mem, Role.Member);

    const assignablePool = people; // anyone in the org can be an assignee
    const authorUserIds = people
      .filter((p) => p.role !== Role.Member)
      .map((p) => p.user.id);

    // --- teams (with hierarchy) ---
    const teamByName = new Map<string, Team>();
    // create parents first
    const ordered = [...orgSpec.teams].sort(
      (a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0),
    );
    for (const t of ordered) {
      const team = await m.save(
        m.create(Team, {
          orgId: org.id,
          name: t.name,
          parentId: t.parent ? (teamByName.get(t.parent)?.id ?? null) : null,
        }),
      );
      teamByName.set(t.name, team);
    }

    // distribute members across teams (round-robin)
    let tmIdx = 0;
    const teamList = [...teamByName.values()];
    for (const p of people) {
      const team = teamList[tmIdx % teamList.length];
      await m.save(
        m.create(TeamMember, {
          orgId: org.id,
          teamId: team.id,
          membershipId: p.membership.id,
        }),
      );
      tmIdx++;
    }

    // --- labels (org-wide) ---
    const labels: Label[] = [];
    for (const l of LABELS) {
      labels.push(
        await m.save(
          m.create(Label, { orgId: org.id, name: l.name, color: l.color }),
        ),
      );
    }
    const labelByName = new Map(labels.map((l) => [l.name, l]));

    // --- projects + board of issues ---
    let titleCursor = 0;
    let priorityCursor = 0;

    for (const projSpec of orgSpec.projects) {
      const team = teamByName.get(projSpec.team)!;
      const project = await m.save(
        m.create(Project, {
          orgId: org.id,
          teamId: team.id,
          name: projSpec.name,
          key: projSpec.key,
          description: projSpec.description,
        }),
      );

      // position counter per column
      const colPos: Record<string, number> = {
        [IssueStatus.Todo]: POSITION_GAP,
        [IssueStatus.InProgress]: POSITION_GAP,
        [IssueStatus.InReview]: POSITION_GAP,
        [IssueStatus.Done]: POSITION_GAP,
      };

      for (let i = 0; i < STATUS_PLAN.length; i++) {
        const status = STATUS_PLAN[i];
        const priority = PRIORITY_CYCLE[priorityCursor++ % PRIORITY_CYCLE.length];
        const title = ISSUE_TITLES[titleCursor++ % ISSUE_TITLES.length];

        const assignee = assignablePool[(i + titleCursor) % assignablePool.length];
        const author = authorUserIds[i % authorUserIds.length];

        // give roughly half the cards a due date; some overdue, some upcoming
        const dueDate =
          i % 2 === 0
            ? daysFromNow(status === IssueStatus.Done ? -5 + i : 3 + i)
            : null;

        const issue = await m.save(
          m.create(Issue, {
            orgId: org.id,
            projectId: project.id,
            title: `${title}`,
            description: `${title} for ${project.name}. Tracked under ${project.key}. Acceptance: behaviour is covered by tests and documented.`,
            status,
            priority,
            assigneeId: status === IssueStatus.Todo && i % 3 === 0 ? null : assignee.membership.id,
            dueDate,
            position: colPos[status],
            createdById: author,
            descriptionVersion: 1,
          }),
        );
        colPos[status] += POSITION_GAP;
        totalIssues++;

        // attach 1-2 labels deterministically
        const labelPicks = [
          labels[(titleCursor + 0) % labels.length],
          labels[(titleCursor + 3) % labels.length],
        ];
        const seenLabel = new Set<string>();
        for (const lab of labelPicks) {
          if (seenLabel.has(lab.id)) continue;
          seenLabel.add(lab.id);
          await m.save(
            m.create(IssueLabel, {
              orgId: org.id,
              issueId: issue.id,
              labelId: lab.id,
            }),
          );
        }
        // mark urgent cards with the "urgent" label too
        if (priority === IssuePriority.Urgent && labelByName.has('urgent')) {
          const urgent = labelByName.get('urgent')!;
          if (!seenLabel.has(urgent.id)) {
            await m.save(
              m.create(IssueLabel, { orgId: org.id, issueId: issue.id, labelId: urgent.id }),
            );
          }
        }

        // add 0-2 comments from varied authors
        const commentCount = i % 3; // 0,1,2 cycling
        for (let c = 0; c < commentCount; c++) {
          const commenter = people[(i + c + 1) % people.length];
          await m.save(
            m.create(Comment, {
              orgId: org.id,
              issueId: issue.id,
              authorId: commenter.user.id,
              body: COMMENT_BODIES[(titleCursor + c) % COMMENT_BODIES.length],
            }),
          );
          totalComments++;
        }
      }
    }

    console.log(
      `  ✓ ${org.name.padEnd(16)} — ${people.length} users, ${teamList.length} teams, ${orgSpec.projects.length} projects`,
    );
  }

  console.log(`\n  Boards populated: ${totalIssues} issues, ${totalComments} comments.`);
}

function printSummary(): void {
  const line = (s: string) => console.log(s);
  line('\n────────────────────────────────────────────────────────────');
  line('  Demo login credentials   (password for ALL: ' + DEMO_PASSWORD + ')');
  line('────────────────────────────────────────────────────────────');
  for (const o of ORGS) {
    line(`\n  ${o.name}  (org slug: ${o.slug})`);
    line(`    Owner   ${o.owner.email}`);
    for (const a of o.admins) line(`    Admin   ${a.email}`);
    for (const mm of o.members) line(`    Member  ${mm.email}`);
  }
  line('\n  API:     http://localhost:3001   (Swagger: /docs)');
  line('  Login:   POST /v1/auth/login  { email, password }');
  line('────────────────────────────────────────────────────────────\n');
}

async function main(): Promise<void> {
  const ds = new DataSource(buildDataSourceOptions());
  await ds.initialize();
  console.log('Seeding demo data…\n');
  try {
    await ds.transaction(async (m) => {
      await purgeDemoData(m);
      await seed(m);
    });
    printSummary();
    console.log('Done. ✅');
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
