/**
 * A request to record an audit entry. `eventId` is the idempotency key: pass a
 * stable, deterministic id (e.g. `issue.created:<issueId>`) so a retried job
 * doesn't double-write. Omit it and the producer will generate one.
 */
export interface AuditEvent {
  eventId?: string;
  orgId?: string | null;
  actorId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
}

/** The queue that audit writes are processed on. */
export const AUDIT_QUEUE = 'audit';

/** The single job name on the audit queue. */
export const AUDIT_JOB = 'record';
