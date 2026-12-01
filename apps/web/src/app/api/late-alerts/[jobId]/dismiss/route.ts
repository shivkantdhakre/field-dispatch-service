import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
  readJsonObjectBody,
  verifySameOriginRequest,
} from '@/lib/bff';

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

const ALLOWED_KEYS = new Set(['scheduleVersion']);

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const { jobId } = await context.params;
  if (!isValidUuid(jobId)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }

  const parsed = await readJsonObjectBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  for (const key of Object.keys(parsed.body)) {
    if (!ALLOWED_KEYS.has(key)) {
      return noStoreJson(
        { message: `Unexpected field "${key}" in dismissal request` },
        400,
      );
    }
  }

  const { scheduleVersion } = parsed.body;
  if (
    typeof scheduleVersion !== 'number' ||
    !Number.isInteger(scheduleVersion) ||
    scheduleVersion < 1
  ) {
    return noStoreJson(
      { message: 'scheduleVersion must be a positive integer' },
      400,
    );
  }

  const result = await forwardJsonToBackend({
    path: `/late-alerts/${jobId}/dismiss`,
    method: 'POST',
    body: { scheduleVersion },
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
