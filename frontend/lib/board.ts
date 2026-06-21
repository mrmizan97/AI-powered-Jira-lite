import { BOARD_COLUMNS, Issue, IssueStatus } from './api';

/** Same gap the backend uses when appending a fresh card. */
const STEP = 1000;

/** Issues bucketed by column, each bucket sorted by position (board order). */
export function groupByColumn(issues: Issue[]): Record<IssueStatus, Issue[]> {
  const groups = {} as Record<IssueStatus, Issue[]>;
  for (const { status } of BOARD_COLUMNS) {
    groups[status] = [];
  }
  for (const issue of issues) {
    (groups[issue.status] ??= []).push(issue);
  }
  for (const status of Object.keys(groups) as IssueStatus[]) {
    groups[status].sort((a, b) => a.position - b.position);
  }
  return groups;
}

/**
 * Pick a `position` for a card dropped at `index` within an already-sorted
 * column — the midpoint between its new neighbours, mirroring the backend's
 * sparse-float scheme so a drop only ever rewrites the one card that moved.
 */
export function positionForDrop(sorted: Issue[], index: number): number {
  const before = sorted[index - 1];
  const after = sorted[index];
  if (!before && !after) return STEP; // empty column
  if (!before) return after.position / 2; // dropped at the top
  if (!after) return before.position + STEP; // dropped at the bottom
  return (before.position + after.position) / 2; // between two cards
}
