import { io, Socket } from 'socket.io-client';
import { API_URL, Comment, Issue, tokenStore } from './api';

/** Board envelope types — must match the backend BoardEvent map. */
export const BoardEvent = {
  IssueCreated: 'issue.created',
  IssueUpdated: 'issue.updated',
  IssueMoved: 'issue.moved',
  IssueDeleted: 'issue.deleted',
  CommentCreated: 'comment.created',
  DescriptionUpdated: 'description.updated',
  Presence: 'presence',
  Typing: 'typing',
} as const;

export interface Viewer {
  userId: string;
  name: string;
}

export interface TypingSignal {
  issueId: string;
  userId: string;
  name: string;
  isTyping: boolean;
}

export interface DescriptionUpdate {
  issueId: string;
  body: string | null;
  version: number;
  actorId: string;
}

export interface LiveNotification {
  id: string;
  type: 'assigned' | 'status' | 'mention';
  issueId: string | null;
  message: string;
  createdAt: string;
  readAt: string | null;
}

/** Every board message arrives wrapped in this envelope. */
interface BoardEnvelope {
  type: string;
  data: unknown;
  seq?: number;
  at: number;
}

export interface BoardHandlers {
  onIssueCreated?: (i: Issue) => void;
  onIssueUpdated?: (i: Issue) => void;
  onIssueMoved?: (m: { id: string; status: Issue['status']; position: number }) => void;
  onIssueDeleted?: (r: { id: string }) => void;
  onCommentCreated?: (c: Comment) => void;
  onDescriptionUpdated?: (d: DescriptionUpdate) => void;
  onPresence?: (viewers: Viewer[]) => void;
  onTyping?: (t: TypingSignal) => void;
  onNotification?: (n: LiveNotification) => void;
  onLive?: (connected: boolean) => void;
}

export interface BoardConnection {
  socket: Socket;
  sendTyping: (issueId: string, isTyping: boolean) => void;
  disconnect: () => void;
}

/**
 * Open a live connection to a board (SRS: FR-RT-1..7). Authenticates with the
 * stored token, subscribes to the project's room, and resumes from the last seen
 * sequence on every (re)connect so nothing is missed across a blip (FR-RT-7).
 * One ordered `board` stream carries issue/comment/description/presence/typing;
 * `notification` carries this user's notifications.
 */
export function connectBoard(
  projectId: string,
  name: string,
  handlers: BoardHandlers,
): BoardConnection {
  const socket = io(`${API_URL}/board`, {
    auth: { token: tokenStore.access },
    transports: ['websocket'],
  });

  // The resume cursor: highest durable sequence we've applied.
  let lastSeq = 0;

  socket.on('connect', () => {
    handlers.onLive?.(true);
    void socket.emit('subscribe', { projectId, name, lastSeq });
  });
  socket.on('disconnect', () => handlers.onLive?.(false));

  socket.on('board', (env: BoardEnvelope) => {
    if (typeof env.seq === 'number' && env.seq > lastSeq) lastSeq = env.seq;
    dispatch(env, handlers);
  });

  socket.on('notification', (n: LiveNotification) => handlers.onNotification?.(n));

  return {
    socket,
    sendTyping: (issueId, isTyping) =>
      socket.emit('typing', { projectId, issueId, isTyping }),
    disconnect: () => socket.disconnect(),
  };
}

function dispatch(env: BoardEnvelope, h: BoardHandlers) {
  switch (env.type) {
    case BoardEvent.IssueCreated:
      return h.onIssueCreated?.(env.data as Issue);
    case BoardEvent.IssueUpdated:
      return h.onIssueUpdated?.(env.data as Issue);
    case BoardEvent.IssueMoved:
      return h.onIssueMoved?.(
        env.data as { id: string; status: Issue['status']; position: number },
      );
    case BoardEvent.IssueDeleted:
      return h.onIssueDeleted?.(env.data as { id: string });
    case BoardEvent.CommentCreated:
      return h.onCommentCreated?.(env.data as Comment);
    case BoardEvent.DescriptionUpdated:
      return h.onDescriptionUpdated?.(env.data as DescriptionUpdate);
    case BoardEvent.Presence:
      return h.onPresence?.(env.data as Viewer[]);
    case BoardEvent.Typing:
      return h.onTyping?.(env.data as TypingSignal);
  }
}
