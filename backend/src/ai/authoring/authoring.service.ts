import { BadRequestException, Injectable } from '@nestjs/common';
import { LlmService } from '../llm/llm.service';
import { redactPii } from '../llm/pii.util';
import { PromptRegistry } from '../prompts/prompt-registry';

/** What the model returns; trimmed and bounded before we hand it back. */
interface DraftedIssue {
  title: string;
  description: string;
}

/** The authoring result, with the prompt version that produced it for tracing. */
export interface IssueDraft {
  title: string;
  description: string;
  promptVersion: number;
}

/**
 * Drafts a full issue (title + structured description) from a one-liner
 * (M5, FR-AI-1). The idea is PII-redacted before it reaches the provider
 * (FR-AI-10), and the model's reply is parsed as structured JSON and sanitised
 * so a malformed or oversized response can't flow downstream unchecked.
 */
@Injectable()
export class AuthoringService {
  constructor(
    private readonly llm: LlmService,
    private readonly prompts: PromptRegistry,
  ) {}

  async draft(idea: string): Promise<IssueDraft> {
    const cleaned = idea.trim();
    if (!cleaned) {
      throw new BadRequestException('Idea must not be empty.');
    }

    const template = this.prompts.authoring;
    const prompt = template.build({ idea: redactPii(cleaned) });

    const out = await this.llm.completeJson<DraftedIssue>(prompt, {
      maxTokens: 700,
    });

    const title = (out.title ?? '').trim().slice(0, 200);
    const description = (out.description ?? '').trim().slice(0, 20000);
    if (!title) {
      throw new BadRequestException(
        'The AI could not draft a title for that idea. Try rephrasing.',
      );
    }

    return { title, description, promptVersion: template.version };
  }
}
