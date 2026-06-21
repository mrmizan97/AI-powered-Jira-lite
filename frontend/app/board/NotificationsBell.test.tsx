import { fireEvent, render, screen } from '@testing-library/react';
import { Notification } from '@/lib/api';
import { NotificationsBell } from './NotificationsBell';

const notifications: Notification[] = [
  {
    id: 'n1',
    type: 'assigned',
    issueId: 'i1',
    message: 'assigned you to "Fix login"',
    readAt: null,
    createdAt: '',
  },
  {
    id: 'n2',
    type: 'mention',
    issueId: 'i2',
    message: 'mentioned you in a comment',
    readAt: '2026-01-01',
    createdAt: '',
  },
];

describe('<NotificationsBell />', () => {
  it('badges the unread count and lists notifications when opened', () => {
    render(<NotificationsBell notifications={notifications} onChange={jest.fn()} />);

    // One of the two is unread.
    expect(screen.getByTestId('unread')).toHaveTextContent('1');

    // The dropdown is closed until clicked.
    expect(screen.queryByTestId('bell-menu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('bell'));
    expect(screen.getByTestId('bell-menu')).toHaveTextContent('Fix login');
  });

  it('optimistically marks a notification read on click', () => {
    const onChange = jest.fn();
    render(<NotificationsBell notifications={notifications} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('bell'));
    fireEvent.click(screen.getByText(/Fix login/));
    // onChange is called with the notification now flagged read.
    const next = onChange.mock.calls[0][0] as Notification[];
    expect(next.find((n) => n.id === 'n1')?.readAt).toBeTruthy();
  });
});
