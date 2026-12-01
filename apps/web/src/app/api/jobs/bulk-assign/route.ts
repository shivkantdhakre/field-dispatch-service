import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
  readJsonObjectBody,
  verifySameOriginRequest,
} from '@/lib/bff';

const ALLOWED_KEYS = new Set(['jobIds', 'technicianId']);

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const parsed = await readJsonObjectBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  for (const key of Object.keys(parsed.body)) {
    if (!ALLOWED_KEYS.has(key)) {
      return noStoreJson(
        { message: `Unexpected field "${key}" in bulk assignment request` },
        400,
      );
    }
  }

  const { jobIds, technicianId } = parsed.body;
  if (
    !Array.isArray(jobIds) ||
    jobIds.length < 1 ||
    jobIds.length > 50 ||
    !jobIds.every((id) => typeof id === 'string' && isValidUuid(id.trim()))
  ) {
    return noStoreJson(
      { message: 'jobIds must contain between 1 and 50 valid UUIDs' },
      400,
    );
  }

  if (typeof technicianId !== 'string' || !isValidUuid(technicianId.trim())) {
    return noStoreJson(
      { message: 'technicianId must be a valid UUID' },
      400,
    );
  }

  const result = await forwardJsonToBackend({
    path: '/jobs/bulk-assign',
    method: 'POST',
    body: {
      jobIds,
      technicianId,
    },
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
