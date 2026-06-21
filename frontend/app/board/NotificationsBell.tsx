'use client';

import { useState } from 'react';
import { Notification, notificationsApi } from '@/lib/api';

/**
 * Notification bell with an unread badge and a dropdown (SRS: FR-RT-6). The list
 * is owned by the page (so live pushes can prepend to it); this component renders
 * it and handles marking read.
 */
export function NotificationsBell({
  notifications,
  onChange,
}: {
  notifications: Notification[];
  onChange: (next: Notification[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const unread = notifications.filter((n) => !n.readAt).length;

  const markRead = async (n: Notification) => {
    if (n.readAt) return;
    onChange(
      notifications.map((x) =>
        x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x,
      ),
    );
    await notificationsApi.markRead(n.id).catch(() => undefined);
  };

  const markAll = async () => {
    const now = new Date().toISOString();
    onChange(notifications.map((n) => ({ ...n, readAt: n.readAt ?? now })));
    await notificationsApi.markAllRead().catch(() => undefined);
  };

  return (
    <div className="bell-wrap">
      <button
        className="bell"
        aria-label="Notifications"
        data-testid="bell"
        onClick={() => setOpen((o) => !o)}
      >
        🔔
        {unread > 0 && (
          <span className="bell-badge" data-testid="unread">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="bell-menu card" data-testid="bell-menu">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button onClick={markAll} className="link">
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 && (
            <p className="board-empty">Nothing yet</p>
          )}
          <ul className="bell-list">
            {notifications.map((n) => (
              <li
                key={n.id}
                className={n.readAt ? 'read' : 'unread'}
                onClick={() => markRead(n)}
              >
                <span className={`tag tag-${n.type}`}>{n.type}</span> {n.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
