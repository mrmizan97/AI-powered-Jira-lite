/** Queue notifications are delivered on (SRS: FR-PLAT-1, FR-RT-6). */
export const NOTIFY_QUEUE = 'notifications';

/** The single job name on the notifications queue. */
export const NOTIFY_JOB = 'deliver';

/** Why a user is being notified. */
export type NotificationType = 'assigned' | 'status' | 'mention';

/**
 * A notification to deliver. `recipientId` is the target user id (already
 * resolved by the producer). `eventId` is the idempotency key so a retried job
 * doesn't double-deliver.
 */
export interface NotifyEvent {
  eventId?: string;
  orgId: string;
  recipientId: string;
  actorId?: string | null;
  type: NotificationType;
  issueId?: string | null;
  message: string;
}
