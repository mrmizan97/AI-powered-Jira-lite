import { io, Socket } from 'socket.io-client';
import { API_URL, Comment, Issue, tokenStore } from './api';

/** Board event names — must match the backend's BoardEvent map (FR-RT-1). */
export const BoardEvent = {
  IssueCreated: 'issue.created',
  IssueUpdated: 'issue.updated',
  IssueMoved: 'issue.moved',
  IssueDeleted: 'issue.deleted',
  CommentCreated: 'comment.created',
} as const;

export interface BoardHandlers {
  onIssueCreated?: (issue: Issue) => void;
  onIssueUpdated?: (issue: Issue) => void;
  onIssueMoved?: (move: { id: string; status: Issue['status']; position: number }) => void;
  onIssueDeleted?: (ref: { id: string }) => void;
  onCommentCreated?: (comment: Comment) => void;
}

/**
 * Open a live connection to a board (SRS: FR-RT-1). Authenticates the handshake
 * with the stored access token and subscribes to the project's room once
 * connected; the server rejects the subscription if the project isn't in our org.
 * Returns the socket so the caller can disconnect on unmount.
 */
export function connectBoard(projectId: string, handlers: BoardHandlers): Socket {
  const socket = io(`${API_URL}/board`, {
    auth: { token: tokenStore.access },
    transports: ['websocket'],
    autoConnect: true,
  });

  socket.on('connect', () => {
    socket.emit('subscribe', { projectId });
  });

  if (handlers.onIssueCreated) socket.on(BoardEvent.IssueCreated, handlers.onIssueCreated);
  if (handlers.onIssueUpdated) socket.on(BoardEvent.IssueUpdated, handlers.onIssueUpdated);
  if (handlers.onIssueMoved) socket.on(BoardEvent.IssueMoved, handlers.onIssueMoved);
  if (handlers.onIssueDeleted) socket.on(BoardEvent.IssueDeleted, handlers.onIssueDeleted);
  if (handlers.onCommentCreated)
    socket.on(BoardEvent.CommentCreated, handlers.onCommentCreated);

  return socket;
}
