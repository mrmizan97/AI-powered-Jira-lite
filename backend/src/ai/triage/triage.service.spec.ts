import { IssuePriority } from '../../tracker/issue-priority.enum';
import { LlmService } from '../llm/llm.service';
import { PromptRegistry } from '../prompts/prompt-registry';
import { TriageService } from './triage.service';

describe('TriageService', () => {
  const prompts = new PromptRegistry();
  const orgLabels = [{ name: 'bug' }, { name: 'frontend' }];
  const labelsRepo = { find: jest.fn().mockResolvedValue(orgLabels) };

  function makeService(modelOutput: unknown): TriageService {
    const llm = {
      completeJson: jest.fn().mockResolvedValue(modelOutput),
    } as unknown as LlmService;
    return new TriageService(llm, prompts, labelsRepo as never);
  }

  it('keeps only labels that exist in the org', async () => {
    const svc = makeService({
      priority: 'high',
      labels: ['bug', 'made-up-label'],
      reason: 'looks like a defect',
    });
    const out = await svc.suggest('Checkout broken');
    expect(out.labels).toEqual(['bug']);
    expect(out.priority).toBe(IssuePriority.High);
    expect(out.promptVersion).toBe(prompts.triage.version);
  });

  it('falls back to Medium for an unknown priority', async () => {
    const svc = makeService({ priority: 'sometimes', labels: [] });
    const out = await svc.suggest('Tweak copy');
    expect(out.priority).toBe(IssuePriority.Medium);
  });

  it('tolerates a model reply with missing fields', async () => {
    const svc = makeService({});
    const out = await svc.suggest('No idea');
    expect(out.labels).toEqual([]);
    expect(out.reason).toBe('');
  });
});
