'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ApiError,
  Comment,
  commentsApi,
  Issue,
  issuesApi,
} from '@/lib/api';

/**
 * Issue detail drawer: collaborative description editing with optimistic
 * concurrency (SRS: FR-RT-5) and a live comment thread with typing indicators
 * (FR-RT-4). Live updates arrive through the page's socket and flow in via the
 * `issue` prop and `commentSignal`.
 */
export function IssueDrawer({
  issue,
  commentSignal,
  typingNames,
  onTyping,
  onIssueChange,
  onClose,
  onError,
}: {
  issue: Issue;
  commentSignal: number;
  typingNames: string[];
  onTyping: (isTyping: boolean) => void;
  onIssueChange: (i: Issue) => void;
  onClose: () => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState(issue.description ?? '');
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState('');
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTyping = useRef(false);

  // While not actively editing, keep the draft in sync with live edits.
  useEffect(() => {
    if (!dirty) setDraft(issue.description ?? '');
  }, [issue.description, issue.descriptionVersion, dirty]);

  // Load comments on open and whenever a live comment lands on this issue.
  useEffect(() => {
    commentsApi.list(issue.id).then(setComments).catch(() => undefined);
  }, [issue.id, commentSignal]);

  const saveDescription = async () => {
    setNotice(null);
    try {
      const updated = await issuesApi.editDescription(
        issue.id,
        draft,
        issue.descriptionVersion,
      );
      onIssueChange(updated);
      setDirty(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Someone saved first — pull the latest and let the user re-apply.
        const fresh = await issuesApi.get(issue.id);
        onIssueChange(fresh);
        setDraft(fresh.description ?? '');
        setDirty(false);
        setNotice('Someone edited this first — reloaded the latest version.');
      } else {
        onError(err instanceof ApiError ? err.message : 'Failed to save');
      }
    }
  };

  const signalTyping = () => {
    if (!isTyping.current) {
      isTyping.current = true;
      onTyping(true);
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      isTyping.current = false;
      onTyping(false);
    }, 1500);
  };

  const postComment = async () => {
    if (!body.trim()) return;
    isTyping.current = false;
    onTyping(false);
    try {
      await commentsApi.create(issue.id, body.trim());
      setBody('');
      setComments(await commentsApi.list(issue.id));
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to comment');
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" data-testid="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <strong>{issue.title}</strong>
          <button onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <label className="drawer-label">
          Description <span className="muted">v{issue.descriptionVersion}</span>
        </label>
        <textarea
          className="drawer-desc"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDirty(true);
          }}
          placeholder="Describe the issue…"
          rows={5}
        />
        <div className="drawer-actions">
          <button onClick={saveDescription} disabled={!dirty}>
            Save description
          </button>
          {notice && <span className="muted">{notice}</span>}
        </div>

        <label className="drawer-label">Comments</label>
        <ul className="comment-list">
          {comments.map((c) => (
            <li key={c.id}>{c.body}</li>
          ))}
          {comments.length === 0 && <li className="muted">No comments yet</li>}
        </ul>

        {typingNames.length > 0 && (
          <p className="typing" data-testid="typing">
            {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing…
          </p>
        )}

        <form
          className="comment-form"
          onSubmit={(e) => {
            e.preventDefault();
            void postComment();
          }}
        >
          <input
            placeholder="Add a comment (use @email to mention)"
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              signalTyping();
            }}
          />
          <button type="submit">Send</button>
        </form>
      </aside>
    </div>
  );
}
