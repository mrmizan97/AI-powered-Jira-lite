import { Injectable } from '@nestjs/common';

/**
 * A single versioned prompt template. `version` is bumped whenever the wording
 * changes so a run can be traced back to the exact prompt that produced it, and
 * A/B comparisons stay honest (SRS: FR-AI-8). `build` renders the final string
 * from typed variables.
 */
export interface PromptTemplate<V = Record<string, unknown>> {
  id: string;
  version: number;
  description: string;
  build: (vars: V) => string;
}

/** Variables for the issue-authoring prompt. */
export interface AuthoringVars {
  idea: string;
}

/** Variables for the triage prompt. */
export interface TriageVars {
  title: string;
  description?: string;
  labels: string[];
  priorities: string[];
}

const AUTHORING: PromptTemplate<AuthoringVars> = {
  id: 'issue.authoring',
  version: 1,
  description:
    'Turn a rough one-liner into a clear issue title and a structured description.',
  build: ({ idea }) =>
    [
      'You are an assistant that turns a rough idea into a well-formed software issue.',
      'Write a concise, specific title (max ~80 chars) and a Markdown description',
      'with short sections: a one-line summary, then "Steps to reproduce" or',
      '"Acceptance criteria" as appropriate. Be faithful to the idea — do not invent',
      'requirements that were not implied.',
      '',
      'Respond with ONLY a JSON object of the form:',
      '{"title": string, "description": string}',
      '',
      `Idea: ${idea}`,
    ].join('\n'),
};

const TRIAGE: PromptTemplate<TriageVars> = {
  id: 'issue.triage',
  version: 1,
  description:
    'Classify an issue: suggest a priority and a subset of existing labels.',
  build: ({ title, description, labels, priorities }) =>
    [
      'You are a triage assistant for a software issue tracker.',
      'Given an issue and the list of labels available in this workspace,',
      'suggest the most fitting priority and 0-3 labels (chosen ONLY from the list).',
      'These are advisory suggestions for a human to confirm.',
      '',
      `Allowed priorities: ${priorities.join(', ')}`,
      `Available labels: ${labels.length ? labels.join(', ') : '(none)'}`,
      '',
      'Respond with ONLY a JSON object of the form:',
      '{"priority": string, "labels": string[], "reason": string}',
      'Use exact label strings from the available list; use [] if none fit.',
      '',
      `Title: ${title}`,
      `Description: ${description ?? '(none)'}`,
    ].join('\n'),
};

/**
 * The central, versioned store of every prompt the AI features use (FR-AI-8).
 * Features ask the registry for a template rather than inlining prompt text, so
 * prompts are auditable, version-pinned, and changeable in one place.
 */
@Injectable()
export class PromptRegistry {
  readonly authoring = AUTHORING;
  readonly triage = TRIAGE;

  /** Metadata for every registered prompt (for an admin/debug endpoint). */
  list(): { id: string; version: number; description: string }[] {
    return [this.authoring, this.triage].map(
      ({ id, version, description }) => ({ id, version, description }),
    );
  }
}
