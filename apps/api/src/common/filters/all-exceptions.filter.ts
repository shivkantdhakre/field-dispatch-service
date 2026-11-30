import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function redactSensitiveText(input: string): string {
  return input
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(
      /((?:password|secret|token|authorization|cookie)\s*[:=]\s*)([^\s,;'"&]+)/gi,
      '$1[REDACTED]',
    );
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const requestId = this.resolveRequestId(request);
    response.setHeader('x-request-id', requestId);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        response.status(status).json({
          statusCode: status,
          message: body,
        });
        return;
      }

      response.status(status).json(body);
      return;
    }

    const method = request?.method ?? 'UNKNOWN';
    const path = request?.url?.split('?')[0] ?? 'UNKNOWN';

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = this.mapPrismaError(exception);
      this.logger.warn(
        JSON.stringify({
          requestId,
          method,
          path,
          statusCode: mapped.status,
          prismaCode: exception.code,
        }),
      );
      response.status(mapped.status).json({
        statusCode: mapped.status,
        message: mapped.message,
        error: mapped.error,
      });
      return;
    }

    const errorName =
      exception instanceof Error ? exception.name : 'UnknownException';

    this.logger.error(
      JSON.stringify({
        requestId,
        method,
        path,
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorName,
      }),
    );

    if (
      (process.env.NODE_ENV || '').trim().toLowerCase() === 'development' &&
      exception instanceof Error &&
      exception.stack
    ) {
      this.logger.debug(`[${requestId}] ${redactSensitiveText(exception.stack)}`);
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      error: 'Internal Server Error',
    });
  }

  private resolveRequestId(request?: Request): string {
    const incoming = request?.header?.('x-request-id')?.trim();
    if (incoming && SAFE_REQUEST_ID_PATTERN.test(incoming)) {
      return incoming;
    }
    return randomUUID();
  }

  private mapPrismaError(error: Prisma.PrismaClientKnownRequestError): {
    status: number;
    message: string;
    error: string;
  } {
    switch (error.code) {
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          message: 'A conflicting record already exists',
          error: 'Conflict',
        };
      case 'P2003':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Invalid reference provided',
          error: 'Bad Request',
        };
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          message: 'Requested record was not found',
          error: 'Not Found',
        };
      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
          error: 'Internal Server Error',
        };
    }
  }
}
