/**
 * Consistent error shape returned by every endpoint (SRS: FR-API-2).
 */
export interface ErrorEnvelope {
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
    timestamp: string;
    path: string;
    requestId?: string;
  };
}
