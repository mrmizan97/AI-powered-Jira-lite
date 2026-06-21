/**
 * The fixed issue workflow (SRS: FR-CORE-3): Todo → In-Progress → In-Review → Done.
 * The order is intentional and used to validate transitions; per-tenant custom
 * workflows are a Tier-4 concern, so for now this ladder is hard-coded.
 */
export enum IssueStatus {
  Todo = 'todo',
  InProgress = 'in_progress',
  InReview = 'in_review',
  Done = 'done',
}

/** Workflow order, low → high. A move is "forward" if the target rank is higher. */
export const STATUS_ORDER: IssueStatus[] = [
  IssueStatus.Todo,
  IssueStatus.InProgress,
  IssueStatus.InReview,
  IssueStatus.Done,
];

/**
 * The columns a Kanban board shows, in display order. Mirrors STATUS_ORDER but
 * kept as its own export so the board layout and the workflow can diverge later
 * without a silent coupling.
 */
export const BOARD_COLUMNS = STATUS_ORDER;
