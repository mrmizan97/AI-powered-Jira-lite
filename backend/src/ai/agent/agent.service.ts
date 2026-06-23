import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { roleSatisfies } from '../../core/rbac/role.enum';
import { LlmService } from '../llm/llm.service';
import {
  AgentToolExecutor,
  ToolDef,
  ToolName,
  toolDef,
  toolsForRole,
} from './agent-tools';
import { AgentAction, AgentActionStatus } from './entities/agent-action.entity';

/** Hard guardrail: the most tool calls one run may make (FR-AI-4.3). */
const MAX_STEPS = 8;

/** What the model returns each turn. */
interface ToolStep {
  action: 'tool';
  tool: string;
  args?: Record<string, unknown>;
  thought?: string;
}
interface FinalStep {
  action: 'final';
  answer: string;
}
type ModelAction = ToolStep | FinalStep;

/** A completed step, surfaced to the caller and the stream. */
export interface AgentStep {
  step: number;
  tool: string;
  status: AgentActionStatus;
  output: string;
}

export type AgentEvent =
  | ({ type: 'step' } & AgentStep)
  | { type: 'answer'; answer: string };

export interface AgentRunResult {
  answer: string;
  steps: AgentStep[];
}

/**
 * The RBAC-aware agent (M7, ADR-8, FR-AI-4). Runs a bounded ReAct loop: the model
 * proposes a tool call (as JSON), the agent **re-checks the tool's RBAC bar
 * against the invoking user's role**, executes it under that identity, audits the
 * attempt, and feeds the result back — until the model gives a final answer or the
 * step limit is hit. The agent can never exceed the user's own authority:
 * disallowed tool calls are denied and audited, never executed.
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly llm: LlmService,
    private readonly tools: AgentToolExecutor,
    private readonly tenant: TenantContext,
    @InjectTenantRepo(AgentAction)
    private readonly actions: TenantScopedRepository<AgentAction>,
  ) {}

  /** Collect a full run into a result (used by the JSON endpoint). */
  async run(goal: string): Promise<AgentRunResult> {
    const steps: AgentStep[] = [];
    let answer = '';
    for await (const event of this.stream(goal)) {
      if (event.type === 'step') {
        const { type, ...step } = event;
        void type;
        steps.push(step);
      } else {
        answer = event.answer;
      }
    }
    return { answer, steps };
  }

  /** Recent agent actions for this org (FR-AI-4.4 — Admin-readable audit). */
  recentActions(limit = 50): Promise<AgentAction[]> {
    return this.actions.find({ order: { createdAt: 'DESC' }, take: limit });
  }

  /** Drive the loop, yielding each step then the final answer (for SSE). */
  async *stream(goal: string): AsyncGenerator<AgentEvent> {
    const runId = randomUUID();
    const allowed = toolsForRole(this.tenant.role);
    const transcript: string[] = [];

    for (let step = 1; step <= MAX_STEPS; step++) {
      const action = await this.nextAction(goal, allowed, transcript);

      if (action.action === 'final') {
        yield { type: 'answer', answer: action.answer };
        return;
      }

      const result = await this.runTool(runId, step, action);
      transcript.push(
        `Step ${step}: ${action.tool}(${JSON.stringify(action.args ?? {})}) -> ${result.output}`,
      );
      yield { type: 'step', ...result };
    }

    // Hit the step limit — close out with a synthesized answer (FR-AI-4.3).
    const answer = await this.finalize(goal, transcript);
    yield { type: 'answer', answer };
  }

  /** Ask the model for the next action; default to a safe "final" on garbage. */
  private async nextAction(
    goal: string,
    allowed: ToolDef[],
    transcript: string[],
  ): Promise<ModelAction> {
    try {
      const action = await this.llm.completeJson<ModelAction>(
        this.buildPrompt(goal, allowed, transcript),
        { maxTokens: 500, system: SYSTEM_PROMPT },
      );
      if (action?.action === 'tool' || action?.action === 'final') {
        return action;
      }
    } catch (err) {
      this.logger.warn(`Agent planning failed: ${(err as Error).message}`);
    }
    return { action: 'final', answer: "I couldn't determine how to proceed." };
  }

  /** RBAC re-check, execute (or deny), and audit — one tool attempt. */
  private async runTool(
    runId: string,
    step: number,
    action: ToolStep,
  ): Promise<AgentStep> {
    const def = toolDef(action.tool);
    const args = action.args ?? {};

    // Defense in depth: re-check the tool's bar against the live role even though
    // the prompt only offered allowed tools (ADR-8, FR-AI-4.2).
    if (!def || !roleSatisfies(this.tenant.role, def.minRole)) {
      const output = def
        ? `Permission denied: "${def.name}" requires ${def.minRole}.`
        : `Unknown tool "${action.tool}".`;
      await this.audit(runId, step, action.tool, args, output, 'denied');
      return { step, tool: action.tool, status: 'denied', output };
    }

    try {
      const output = await this.tools.run(def.name as ToolName, args);
      await this.audit(runId, step, def.name, args, output, 'ok');
      return { step, tool: def.name, status: 'ok', output };
    } catch (err) {
      const output = (err as Error).message;
      await this.audit(runId, step, def.name, args, output, 'error');
      return { step, tool: def.name, status: 'error', output };
    }
  }

  private async audit(
    runId: string,
    step: number,
    tool: string,
    input: Record<string, unknown>,
    output: string,
    status: AgentActionStatus,
  ): Promise<void> {
    await this.actions.save({
      userId: this.tenant.userId,
      runId,
      step,
      tool,
      input,
      output: output.slice(0, 2000),
      status,
    });
  }

  /** Final synthesis when the step budget runs out. */
  private async finalize(goal: string, transcript: string[]): Promise<string> {
    try {
      const out = await this.llm.chat(
        [
          {
            role: 'user',
            content: `Goal: ${goal}\n\nActions taken:\n${transcript.join(
              '\n',
            )}\n\nSummarize what was accomplished in 1-3 sentences.`,
          },
        ],
        { maxTokens: 300, system: SYSTEM_PROMPT },
      );
      return out.text.trim();
    } catch {
      return 'Reached the step limit before completing the goal.';
    }
  }

  private buildPrompt(
    goal: string,
    allowed: ToolDef[],
    transcript: string[],
  ): string {
    const tools = allowed
      .map((t) => `- ${t.name} ${t.args} — ${t.description}`)
      .join('\n');
    return [
      `Goal: ${goal}`,
      '',
      'Tools available to you (only these — you have no others):',
      tools,
      '',
      transcript.length
        ? `So far:\n${transcript.join('\n')}\n`
        : 'No actions taken yet.\n',
      'Decide the next step. Respond with ONLY one JSON object:',
      '  {"action":"tool","tool":"<name>","args":{...},"thought":"<why>"}',
      '  {"action":"final","answer":"<answer to the user>"}',
      'Use a tool only when it advances the goal. When done, return a final answer',
      'citing the issue ids you touched.',
    ].join('\n');
  }
}

const SYSTEM_PROMPT =
  'You are a project-management agent that acts on a tracker by calling tools. ' +
  'You only ever use the tools offered to you. You never claim to have done ' +
  'something a tool result does not support.';
