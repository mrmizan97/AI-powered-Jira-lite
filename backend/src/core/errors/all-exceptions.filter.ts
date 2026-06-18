import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorEnvelope } from './error-envelope';

/**
 * Catches everything and returns a consistent ErrorEnvelope (SRS: FR-API-2).
 * Unexpected errors are logged with stack; client never sees internals.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let code = 'INTERNAL_ERROR';
    let message = 'Internal server error';
    let details: unknown;

    if (exception instanceof HttpException) {
      const res = exception.getResponse();
      code = HttpStatus[status] ?? code;
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const body = res as Record<string, unknown>;
        message = (body.message as string) ?? exception.message;
        details = body.message ?? undefined;
      }
    } else if (exception instanceof Error) {
      message = 'Internal server error';
      this.logger.error(exception.message, exception.stack);
    }

    const envelope: ErrorEnvelope = {
      error: {
        statusCode: status,
        code,
        message,
        details,
        timestamp: new Date().toISOString(),
        path: request.url,
        requestId: (request.headers['x-request-id'] as string) ?? undefined,
      },
    };

    response.status(status).json(envelope);
  }
}
