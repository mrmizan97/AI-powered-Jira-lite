import { Issue } from './api';
import { groupByColumn, positionForDrop } from './board';

/** Bare-minimum issue for board math — only the fields the helpers read matter. */
function issue(partial: Partial<Issue> & Pick<Issue, 'id' | 'status' | 'position'>): Issue {
  return {
    orgId: 'o',
    projectId: 'p',
    title: partial.id,
    description: null,
    priority: 'medium',
    assigneeId: null,
    dueDate: null,
    createdById: 'u',
    createdAt: '',
    updatedAt: '',
    ...partial,
  } as Issue;
}

describe('groupByColumn', () => {
  it('buckets issues by status and sorts each column by position', () => {
    const groups = groupByColumn([
      issue({ id: 'b', status: 'todo', position: 2000 }),
      issue({ id: 'a', status: 'todo', position: 1000 }),
      issue({ id: 'c', status: 'done', position: 500 }),
    ]);

    expect(groups.todo.map((i) => i.id)).toEqual(['a', 'b']);
    expect(groups.done.map((i) => i.id)).toEqual(['c']);
    expect(groups.in_progress).toEqual([]);
  });
});

describe('positionForDrop', () => {
  const sorted = [
    issue({ id: 'a', status: 'todo', position: 1000 }),
    issue({ id: 'b', status: 'todo', position: 2000 }),
  ];

  it('uses the default step for an empty column', () => {
    expect(positionForDrop([], 0)).toBe(1000);
  });

  it('halves the first position when dropped at the top', () => {
    expect(positionForDrop(sorted, 0)).toBe(500);
  });

  it('appends a step past the last when dropped at the bottom', () => {
    expect(positionForDrop(sorted, 2)).toBe(3000);
  });

  it('takes the midpoint when dropped between two cards', () => {
    expect(positionForDrop(sorted, 1)).toBe(1500);
  });
});
