import { Injectable } from '@nestjs/common';
import { Role } from '../../core/rbac/role.enum';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { IssuesService } from '../../tracker/issues/issues.service';

/** The tools the agent may call (FR-AI-4.1). */
export type ToolName =
  | 'query_issues'
  | 'create_issue'
  | 'assign_issue'
  | 'delete_issue';

/**
 * A tool's contract. `minRole` is the per-tool RBAC bar the executor re-checks
 * on every call (ADR-8) — the agent can never use a tool the invoking user
 * couldn't use directly. `args` is a human/LLM-readable hint of the shape.
 */
export interface ToolDef {
  name: ToolName;
  minRole: Role;
  description: string;
  args: string;
}

export const TOOL_DEFS: ToolDef[] = [
  {
    name: 'query_issues',
    minRole: Role.Member,
    description: 'List issues, optionally filtered. Use this to find issues.',
    args: '{ "projectId"?: uuid, "status"?: string, "assigneeId"?: uuid, "q"?: string }',
  },
  {
    name: 'create_issue',
    minRole: Role.Member,
    description: 'Create a new issue in a project.',
    args: '{ "projectId": uuid, "title": string, "description"?: string, "priority"?: "low|medium|high|urgent" }',
  },
  {
    name: 'assign_issue',
    minRole: Role.Member,
    description: 'Assign an existing issue to a member.',
    args: '{ "issueId": uuid, "assigneeId": uuid }',
  },
  {
    name: 'delete_issue',
    minRole: Role.Admin, // destructive — elevated
    description: 'Permanently delete an issue. Admins and Owners only.',
    args: '{ "issueId": uuid }',
  },
];

/** The per-role allow-list (FR-AI-4.3): tools whose bar this role clears. */
export function toolsForRole(role: Role): ToolDef[] {
  return TOOL_DEFS.filter((t) => roleRank(role) >= roleRank(t.minRole));
}

export function toolDef(name: string): ToolDef | undefined {
  return TOOL_DEFS.find((t) => t.name === name);
}

function roleRank(role: Role): number {
  return { [Role.Owner]: 3, [Role.Admin]: 2, [Role.Member]: 1 }[role] ?? 0;
}

/**
 * Executes a tool under the caller's identity (M7, ADR-8). Reuses the real
 * {@link IssuesService} so an agent action takes the exact same path as a human
 * one — tenant scoping, audit, board broadcast, RAG re-index all happen. The
 * RBAC re-check itself lives in {@link AgentService} (one place, before every
 * call); this class validates arguments and performs the action.
 */
@Injectable()
export class AgentToolExecutor {
  constructor(
    private readonly issues: IssuesService,
    private readonly tenant: TenantContext,
  ) {}

  async run(name: ToolName, args: Record<string, unknown>): Promise<string> {
    switch (name) {
      case 'query_issues':
        return this.queryIssues(args);
      case 'create_issue':
        return this.createIssue(args);
      case 'assign_issue':
        return this.assignIssue(args);
      case 'delete_issue':
        return this.deleteIssue(args);
      default:
        throw new Error(`Unknown tool "${name as string}"`);
    }
  }

  private async queryIssues(args: Record<string, unknown>): Promise<string> {
    const issues = await this.issues.list({
      projectId: args.projectId as string | undefined,
      status: args.status as never,
      assigneeId: args.assigneeId as string | undefined,
      q: args.q as string | undefined,
    });
    const slim = issues.slice(0, 15).map((i) => ({
      id: i.id,
      title: i.title,
      status: i.status,
      priority: i.priority,
      assigneeId: i.assigneeId,
    }));
    return JSON.stringify({ count: issues.length, issues: slim });
  }

  private async createIssue(args: Record<string, unknown>): Promise<string> {
    const projectId = this.requireString(args, 'projectId');
    const title = this.requireString(args, 'title');
    const issue = await this.issues.create(this.tenant.userId, {
      projectId,
      title,
      description: args.description as string | undefined,
      priority: args.priority as never,
    });
    return `Created issue ${issue.id}: "${issue.title}"`;
  }

  private async assignIssue(args: Record<string, unknown>): Promise<string> {
    const issueId = this.requireString(args, 'issueId');
    const assigneeId = this.requireString(args, 'assigneeId');
    await this.issues.update(issueId, this.tenant.userId, { assigneeId });
    return `Assigned issue ${issueId} to ${assigneeId}`;
  }

  private async deleteIssue(args: Record<string, unknown>): Promise<string> {
    const issueId = this.requireString(args, 'issueId');
    await this.issues.remove(issueId, this.tenant.userId);
    return `Deleted issue ${issueId}`;
  }

  private requireString(args: Record<string, unknown>, key: string): string {
    const value = args[key];
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`Tool argument "${key}" is required`);
    }
    return value;
  }
}
