/**
 * The events the board gateway broadcasts (SRS: FR-RT-1). Clients viewing a board
 * react to these without polling. Kept as a const map so both the gateway and the
 * frontend can share the exact string names.
 */
export const BoardEvent = {
  IssueCreated: 'issue.created',
  IssueUpdated: 'issue.updated',
  IssueMoved: 'issue.moved',
  IssueDeleted: 'issue.deleted',
  CommentCreated: 'comment.created',
} as const;

export type BoardEventName = (typeof BoardEvent)[keyof typeof BoardEvent];

/**
 * Room name for a board. Namespacing by orgId as well as projectId means a leaked
 * or guessed projectId still can't cross tenants — the room simply won't match
 * (defence in depth on top of the join-time org check). (SRS: FR-RT-8.)
 */
export function boardRoom(orgId: string, projectId: string): string {
  return `org:${orgId}:project:${projectId}`;
}
