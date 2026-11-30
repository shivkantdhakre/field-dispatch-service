import type { ArgumentsHost } from '@nestjs/common';
import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AllExceptionsFilter,
  redactSensitiveText,
} from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  function createMockHost(headerValue?: string) {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const setHeader = jest.fn();

    const mockReq = {
      method: 'POST',
      url: '/auth/login?foo=bar',
      header: jest.fn((name: string) =>
        name.toLowerCase() === 'x-request-id' ? headerValue : undefined,
      ),
    };
    const mockRes = { status, setHeader };

    const host = {
      switchToHttp: () => ({
        getRequest: () => mockReq,
        getResponse: () => mockRes,
      }),
    } as unknown as ArgumentsHost;

    return { host, status, json, setHeader };
  }

  it('redacts database URLs, bearer tokens, and passwords from diagnostic strings', () => {
    const scrubbed = redactSensitiveText(
      'Error connecting postgresql://user:supersecret@db.host:5432/prod Bearer abc.def.ghi password=MyPassword123',
    );
    expect(scrubbed).not.toContain('supersecret');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).not.toContain('MyPassword123');
    expect(scrubbed).toContain('[REDACTED_DATABASE_URL]');
    expect(scrubbed).toContain('Bearer [REDACTED_TOKEN]');
  });

  it('never logs raw error messages or credentials on unexpected exceptions and sets x-request-id', () => {
    const filter = new AllExceptionsFilter();
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const { host, status, json, setHeader } = createMockHost('req-corr-123');

    filter.catch(
      new Error('postgresql://dispatch:secretpass@localhost:5433/db failed'),
      host,
    );

    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'req-corr-123');
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Internal server error',
      error: 'Internal Server Error',
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0][0]);
    expect(logged).toContain('req-corr-123');
    expect(logged).not.toContain('secretpass');
    expect(logged).not.toContain('postgresql://');

    errorSpy.mockRestore();
  });

  it('maps Prisma known errors cleanly and preserves HttpException responses', () => {
    const filter = new AllExceptionsFilter();
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const { host: prismaHost, status: prismaStatus, json: prismaJson } =
      createMockHost();

    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    filter.catch(p2002, prismaHost);
    expect(prismaStatus).toHaveBeenCalledWith(409);
    expect(prismaJson).toHaveBeenCalledWith({
      statusCode: 409,
      message: 'A conflicting record already exists',
      error: 'Conflict',
    });

    const { host: httpHost, status: httpStatus, json: httpJson } =
      createMockHost();
    filter.catch(new HttpException('Forbidden', HttpStatus.FORBIDDEN), httpHost);
    expect(httpStatus).toHaveBeenCalledWith(403);
    expect(httpJson).toHaveBeenCalledWith({
      statusCode: 403,
      message: 'Forbidden',
    });

    warnSpy.mockRestore();
  });
});
