'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  authApi,
  CurrentUser,
  Issue,
  IssuePriority,
  IssueStatus,
  Notification,
  Project,
  issuesApi,
  notificationsApi,
  projectsApi,
  tokenStore,
} from '@/lib/api';
import {
  BoardConnection,
  connectBoard,
  LiveNotification,
  TypingSignal,
  Viewer,
} from '@/lib/realtime';
import { Board } from './Board';
import { IssueDrawer } from './IssueDrawer';
import { NotificationsBell } from './NotificationsBell';
import { PresenceBar } from './PresenceBar';

export default function BoardPage() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [typing, setTyping] = useState<TypingSignal[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentSignal, setCommentSignal] = useState(0);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conn = useRef<BoardConnection | null>(null);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;

  // Load session + projects once.
  useEffect(() => {
    if (!tokenStore.access) {
      setError('Sign in on the dashboard first.');
      return;
    }
    authApi.me().then(setUser).catch(() => setError('Sign in on the dashboard first.'));
    projectsApi
      .list()
      .then((p) => {
        setProjects(p);
        if (p.length) setProjectId((cur) => cur || p[0].id);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load projects'));
    notificationsApi.list().then(setNotifications).catch(() => undefined);
  }, []);

  const upsert = (issue: Issue) =>
    setIssues((cur) =>
      cur.some((i) => i.id === issue.id)
        ? cur.map((i) => (i.id === issue.id ? issue : i))
        : [...cur, issue],
    );

  // (Re)connect whenever the project or user changes.
  useEffect(() => {
    if (!projectId || !user) return;
    let active = true;

    issuesApi
      .list({ projectId })
      .then((list) => active && setIssues(list))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load issues'));

    const c = connectBoard(projectId, user.name, {
      onIssueCreated: (i) => upsert(i),
      onIssueUpdated: (i) => upsert(i),
      onIssueMoved: (m) =>
        setIssues((cur) =>
          cur.map((i) =>
            i.id === m.id ? { ...i, status: m.status, position: m.position } : i,
          ),
        ),
      onIssueDeleted: (r) => setIssues((cur) => cur.filter((i) => i.id !== r.id)),
      onCommentCreated: (c) => {
        // Nudge the open drawer to refetch when a comment lands on its issue.
        if (c.issueId === selectedRef.current) setCommentSignal((n) => n + 1);
      },
      onDescriptionUpdated: (d) =>
        setIssues((cur) =>
          cur.map((i) =>
            i.id === d.issueId
              ? { ...i, description: d.body, descriptionVersion: d.version }
              : i,
          ),
        ),
      onPresence: (v) => setViewers(v),
      onTyping: (t) => handleTyping(t),
      onNotification: (n) => setNotifications((cur) => [toNotification(n), ...cur]),
      onLive: (connected) => setLive(connected),
    });
    conn.current = c;

    return () => {
      active = false;
      c.disconnect();
      conn.current = null;
      setViewers([]);
      setLive(false);
    };
  }, [projectId, user]);

  // Typing signals self-expire after a short quiet period.
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const handleTyping = useCallback((t: TypingSignal) => {
    setTyping((cur) => {
      const without = cur.filter((x) => x.userId !== t.userId);
      return t.isTyping ? [...without, t] : without;
    });
    if (t.isTyping) {
      clearTimeout(typingTimers.current[t.userId]);
      typingTimers.current[t.userId] = setTimeout(() => {
        setTyping((cur) => cur.filter((x) => x.userId !== t.userId));
      }, 3000);
    }
  }, []);

  const move = useCallback(
    (issueId: string, status: IssueStatus, position: number) => {
      setIssues((cur) =>
        cur.map((i) => (i.id === issueId ? { ...i, status, position } : i)),
      );
      issuesApi
        .move(issueId, status, position)
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Move failed'));
    },
    [],
  );

  const selected = issues.find((i) => i.id === selectedId) ?? null;

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1>Board</h1>
          <p className="subtitle">Realtime collaboration (M4)</p>
        </div>
        <NotificationsBell
          notifications={notifications}
          onChange={setNotifications}
        />
      </div>

      {error && (
        <div className="card" style={{ borderColor: 'var(--bad)' }}>
          {error}
        </div>
      )}

      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <label>
          Project{' '}
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {projects.length === 0 && <option value="">No projects yet</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} · {p.name}
              </option>
            ))}
          </select>
        </label>
        <span className="status">
          <span className={`dot ${live ? 'ok' : ''}`} /> {live ? 'Live' : 'Offline'}
        </span>
        <PresenceBar viewers={viewers} />
      </div>

      {projectId && user && <NewIssue projectId={projectId} onError={setError} />}

      {projectId ? (
        <Board issues={issues} onMove={move} onCardClick={(i) => setSelectedId(i.id)} />
      ) : (
        <p className="board-empty">Create a project on the dashboard to get started.</p>
      )}

      {selected && (
        <IssueDrawer
          issue={selected}
          commentSignal={commentSignal}
          typingNames={typing
            .filter((t) => t.issueId === selected.id)
            .map((t) => t.name)}
          onTyping={(isTyping) => conn.current?.sendTyping(selected.id, isTyping)}
          onIssueChange={upsert}
          onClose={() => setSelectedId(null)}
          onError={setError}
        />
      )}
    </main>
  );
}

function toNotification(n: LiveNotification): Notification {
  return {
    id: n.id,
    type: n.type,
    issueId: n.issueId,
    message: n.message,
    readAt: n.readAt,
    createdAt: n.createdAt,
  };
}

function NewIssue({
  projectId,
  onError,
}: {
  projectId: string;
  onError: (m: string | null) => void;
}) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('medium');

  return (
    <form
      className="card"
      style={{ display: 'flex', gap: 8 }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onError(null);
        try {
          await issuesApi.create({ projectId, title: title.trim(), priority });
          setTitle('');
        } catch (err) {
          onError(err instanceof ApiError ? err.message : 'Failed to create issue');
        }
      }}
    >
      <input
        placeholder="New issue title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        style={{ flex: 1 }}
      />
      <select value={priority} onChange={(e) => setPriority(e.target.value as IssuePriority)}>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
        <option value="urgent">Urgent</option>
      </select>
      <button type="submit">Add</button>
    </form>
  );
}
