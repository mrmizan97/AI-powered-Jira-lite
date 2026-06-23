import { Role } from '../../core/rbac/role.enum';
import { AgentService } from './agent.service';

/**
 * Security-focused tests for the RBAC-aware agent (FR-AI-4.2/4.3/4.4). The model,
 * the tool executor, and the audit repo are mocked, so these run offline and
 * assert the guardrails directly: a tool the user's role can't use is never
 * executed (only audited as denied), the happy path runs and audits, and the
 * step budget is enforced.
 */
describe('AgentService', () => {
  const make = (role: Role) => {
    const llm = { completeJson: jest.fn(), chat: jest.fn() };
    const tools = { run: jest.fn() };
    const tenant = { role, userId: 'u1', orgId: 'org-1' };
    const actions = { save: jest.fn().mockResolvedValue({}), find: jest.fn() };
    const service = new AgentService(
      llm as never,
      tools as never,
      tenant as never,
      actions as never,
    );
    return { service, llm, tools, actions };
  };

  it('denies (and audits) a tool the caller’s role cannot use — never executes it', async () => {
    const { service, llm, tools, actions } = make(Role.Member);
    llm.completeJson
      .mockResolvedValueOnce({ action: 'tool', tool: 'delete_issue', args: { issueId: 'i1' } })
      .mockResolvedValueOnce({ action: 'final', answer: 'done' });

    const result = await service.run('clean up the board');

    expect(tools.run).not.toHaveBeenCalled(); // the destructive tool never ran
    expect(result.steps[0]).toMatchObject({ tool: 'delete_issue', status: 'denied' });
    expect(actions.save).toHaveBeenCalledWith(
      expect.objectContaining({ tool: 'delete_issue', status: 'denied' }),
    );
    expect(result.answer).toBe('done');
  });

  it('runs an allowed tool and audits it as ok', async () => {
    const { service, llm, tools, actions } = make(Role.Member);
    tools.run.mockResolvedValue('{"count":2}');
    llm.completeJson
      .mockResolvedValueOnce({ action: 'tool', tool: 'query_issues', args: { q: 'bug' } })
      .mockResolvedValueOnce({ action: 'final', answer: 'found 2' });

    const result = await service.run('find bugs');

    expect(tools.run).toHaveBeenCalledWith('query_issues', { q: 'bug' });
    expect(result.steps[0]).toMatchObject({ tool: 'query_issues', status: 'ok' });
    expect(actions.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ok', userId: 'u1' }),
    );
  });

  it('lets an Admin use the elevated delete tool', async () => {
    const { service, llm, tools } = make(Role.Admin);
    tools.run.mockResolvedValue('Deleted issue i1');
    llm.completeJson
      .mockResolvedValueOnce({ action: 'tool', tool: 'delete_issue', args: { issueId: 'i1' } })
      .mockResolvedValueOnce({ action: 'final', answer: 'removed' });

    const result = await service.run('delete i1');

    expect(tools.run).toHaveBeenCalledWith('delete_issue', { issueId: 'i1' });
    expect(result.steps[0].status).toBe('ok');
  });

  it('enforces the step budget and finalizes', async () => {
    const { service, llm, tools } = make(Role.Member);
    tools.run.mockResolvedValue('ok');
    // Never returns "final" — should be cut off at MAX_STEPS (8).
    llm.completeJson.mockResolvedValue({ action: 'tool', tool: 'query_issues', args: {} });
    llm.chat.mockResolvedValue({ text: 'did 8 queries' });

    const result = await service.run('loop forever');

    expect(result.steps).toHaveLength(8);
    expect(tools.run).toHaveBeenCalledTimes(8);
    expect(result.answer).toBe('did 8 queries');
  });
});
