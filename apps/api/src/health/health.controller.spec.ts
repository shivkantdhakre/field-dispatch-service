import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  function createResponseMock(): {
    res: Response;
    statusMock: jest.Mock;
  } {
    const statusMock = jest.fn();
    return {
      res: { status: statusMock } as unknown as Response,
      statusMock,
    };
  }

  it('returns HTTP 200 and connected status when SELECT 1 succeeds', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const service = new HealthService(prisma);
    const controller = new HealthController(service);
    const { res, statusMock } = createResponseMock();

    const body = await controller.check(res);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(statusMock).toHaveBeenCalledWith(HttpStatus.OK);
    expect(body.status).toBe('ok');
    expect(body.database).toBe('connected');
    expect(typeof body.timestamp).toBe('string');
  });

  it('returns HTTP 503 and disconnected status when PostgreSQL is unreachable', async () => {
    const queryRaw = jest
      .fn()
      .mockRejectedValue(new Error('Connection refused'));
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const service = new HealthService(prisma);
    const controller = new HealthController(service);
    const { res, statusMock } = createResponseMock();

    const errorLogSpy = jest
      .spyOn(
        (service as unknown as { logger: { error: (msg: string) => void } })
          .logger,
        'error',
      )
      .mockImplementation(() => undefined);

    try {
      const body = await controller.check(res);

      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      expect(body.status).toBe('error');
      expect(body.database).toBe('disconnected');
      expect(typeof body.timestamp).toBe('string');
    } finally {
      errorLogSpy.mockRestore();
    }
  });
});
