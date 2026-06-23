import { Injectable } from '@nestjs/common';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Label } from '../../tracker/entities/label.entity';
import { IssuePriority } from '../../tracker/issue-priority.enum';
import { LlmService } from '../llm/llm.service';
import { redactPii } from '../llm/pii.util';
import { PromptRegistry } from '../prompts/prompt-registry';

/** Raw model output before validation against the org's real vocabulary. */
interface TriageRaw {
  priority?: string;
  labels?: string[];
  reason?: string;
}

/** A validated, advisory triage suggestion. */
export interface TriageSuggestion {
  priority: IssuePriority;
  labels: string[];
  reason: string;
  promptVersion: number;
}

const PRIORITIES = Object.values(IssuePriority);

/**
 * Suggests a priority and labels for an issue on create (M5, FR-AI-2). Strictly
 * advisory: the model only ever picks from the org's own labels and the fixed
 * priority scale, and anything it returns outside those sets is dropped. Input
 * is PII-redacted before it leaves the system (FR-AI-10).
 */
@Injectable()
export class TriageService {
  constructor(
    private readonly llm: LlmService,
    private readonly prompts: PromptRegistry,
    @InjectTenantRepo(Label)
    private readonly labels: TenantScopedRepository<Label>,
  ) {}

  async suggest(
    title: string,
    description?: string,
  ): Promise<TriageSuggestion> {
    const orgLabels = await this.labels.find({ order: { name: 'ASC' } });
    const labelNames = orgLabels.map((l) => l.name);

    const template = this.prompts.triage;
    const prompt = template.build({
      title: redactPii(title),
      description: description ? redactPii(description) : undefined,
      labels: labelNames,
      priorities: PRIORITIES,
    });

    const out = await this.llm.completeJson<TriageRaw>(prompt, {
      maxTokens: 300,
    });

    return {
      priority: this.coercePriority(out.priority),
      // Keep only labels that actually exist in this org — never invent one.
      labels: (out.labels ?? []).filter((name) => labelNames.includes(name)),
      reason: (out.reason ?? '').trim().slice(0, 500),
      promptVersion: template.version,
    };
  }

  /** Map the model's priority onto the real enum, defaulting to Medium. */
  private coercePriority(value: string | undefined): IssuePriority {
    const match = PRIORITIES.find(
      (p) => p === (value ?? '').trim().toLowerCase(),
    );
    return match ?? IssuePriority.Medium;
  }
}
