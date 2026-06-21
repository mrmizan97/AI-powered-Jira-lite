/**
 * Issue priority (SRS: FR-CORE-2). Plain four-level scale; the rank is handy for
 * sorting "most urgent first" without a CASE in every query.
 */
export enum IssuePriority {
  Low = 'low',
  Medium = 'medium',
  High = 'high',
  Urgent = 'urgent',
}

/** Higher number = more urgent. */
export const PRIORITY_RANK: Record<IssuePriority, number> = {
  [IssuePriority.Low]: 1,
  [IssuePriority.Medium]: 2,
  [IssuePriority.High]: 3,
  [IssuePriority.Urgent]: 4,
};
