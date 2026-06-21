/**
 * Board event types (SRS: FR-RT-1/3/4/5). Every realtime message to a board is a
 * single `board` socket event carrying an envelope whose `type` is one of these,
 * so the client has one ordered stream to consume and resume (FR-RT-7).
 *
 * Durable types (issue/comment/description changes) get a sequence number and are
 * buffered for replay; ephemeral types (presence, typing) are fire-and-forget.
 */
export const BoardEvent = {
  IssueCreated: 'issue.created',
  IssueUpdated: 'issue.updated',
  IssueMoved: 'issue.moved',
  IssueDeleted: 'issue.deleted',
  CommentCreated: 'comment.created',
  DescriptionUpdated: 'description.updated',
  // Ephemeral (no sequence, not replayed):
  Presence: 'presence',
  Typing: 'typing',
} as const;

export type BoardEventName = (typeof BoardEvent)[keyof typeof BoardEvent];

/** The single socket event name all board messages are delivered under. */
export const BOARD_CHANNEL = 'board';

/** Envelope wrapping every board message. `seq` is set only for durable events. */
export interface BoardEnvelope {
  type: BoardEventName;
  data: unknown;
  seq?: number;
  at: number;
}

/**
 * Room name for a board. Namespacing by orgId as well as projectId means a leaked
 * or guessed projectId still can't cross tenants — the room simply won't match
 * (defence in depth on top of the join-time org check). (SRS: FR-RT-8.)
 */
export function boardRoom(orgId: string, projectId: string): string {
  return `org:${orgId}:project:${projectId}`;
}

/** Per-user room for direct messages like notifications (SRS: FR-RT-6). */
export function userRoom(orgId: string, userId: string): string {
  return `org:${orgId}:user:${userId}`;
}
