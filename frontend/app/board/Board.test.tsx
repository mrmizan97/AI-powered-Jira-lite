import { fireEvent, render, screen } from '@testing-library/react';
import { Issue } from '@/lib/api';
import { Board } from './Board';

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

describe('<Board />', () => {
  const issues = [
    issue({ id: 'i1', status: 'todo', position: 1000, title: 'Fix login' }),
    issue({ id: 'i2', status: 'done', position: 1000, title: 'Ship docs' }),
  ];

  it('renders the four columns and places cards in the right one', () => {
    render(<Board issues={issues} onMove={jest.fn()} />);

    expect(screen.getByText('Todo')).toBeInTheDocument();
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByText('In Review')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();

    // The "Fix login" card lives under the Todo column, not Done.
    expect(screen.getByTestId('col-todo')).toHaveTextContent('Fix login');
    expect(screen.getByTestId('col-todo')).not.toHaveTextContent('Ship docs');
  });

  it('reports a cross-column drop with a midpoint position', () => {
    const onMove = jest.fn();
    render(<Board issues={issues} onMove={onMove} />);

    // Drop the Todo card onto the Done column.
    fireEvent.drop(screen.getByTestId('col-done'), {
      dataTransfer: { getData: () => 'i1' },
    });

    // Appended past the single Done card (position 1000) → 1000 + step.
    expect(onMove).toHaveBeenCalledWith('i1', 'done', 2000);
  });
});
