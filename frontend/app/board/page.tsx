'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  Issue,
  IssuePriority,
  IssueStatus,
  Project,
  issuesApi,
  projectsApi,
  tokenStore,
} from '@/lib/api';
import { connectBoard } from '@/lib/realtime';
import { Board } from './Board';

export default function BoardPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string>('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  // Load the org's projects once we have a session.
  useEffect(() => {
    if (!tokenStore.access) {
      setError('Sign in on the dashboard first.');
      return;
    }
    projectsApi
      .list()
      .then((p) => {
        setProjects(p);
        if (p.length) setProjectId((cur) => cur || p[0].id);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load projects'));
  }, []);

  // Whenever the selected project changes: (re)load its issues and open a live
  // connection so other people's changes show up without a refresh (FR-RT-1).
  useEffect(() => {
    if (!projectId) return;
    let active = true;

    issuesApi
      .list({ projectId })
      .then((list) => active && setIssues(list))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load issues'));

    const socket = connectBoard(projectId, {
      onIssueCreated: (issue) =>
        setIssues((cur) => (cur.some((i) => i.id === issue.id) ? cur : [...cur, issue])),
      onIssueUpdated: (issue) =>
        setIssues((cur) => cur.map((i) => (i.id === issue.id ? issue : i))),
      onIssueMoved: (move) =>
        setIssues((cur) =>
          cur.map((i) =>
            i.id === move.id ? { ...i, status: move.status, position: move.position } : i,
          ),
        ),
      onIssueDeleted: (ref) => setIssues((cur) => cur.filter((i) => i.id !== ref.id)),
    });
    socket.on('connect', () => active && setLive(true));
    socket.on('disconnect', () => active && setLive(false));

    return () => {
      active = false;
      setLive(false);
      socket.disconnect();
    };
  }, [projectId]);

  const move = useCallback(
    (issueId: string, status: IssueStatus, position: number) => {
      // Optimistic: reflect the drop immediately, then persist.
      setIssues((cur) =>
        cur.map((i) => (i.id === issueId ? { ...i, status, position } : i)),
      );
      issuesApi
        .move(issueId, status, position)
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Move failed'));
    },
    [],
  );

  return (
    <main>
      <h1>Board</h1>
      <p className="subtitle">Core tracker (M2)</p>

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
      </div>

      {projectId && <NewIssue projectId={projectId} onError={setError} />}

      {projectId ? (
        <Board issues={issues} onMove={move} />
      ) : (
        <p className="board-empty">Create a project on the dashboard to get started.</p>
      )}
    </main>
  );
}

/** Inline "quick add" — the realtime event puts the new card on the board. */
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
