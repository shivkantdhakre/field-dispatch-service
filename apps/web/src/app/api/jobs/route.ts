import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  noStoreJson,
  readJsonObjectBody,
  verifySameOriginRequest,
} from '@/lib/bff';

const ALLOWED_JOB_LIST_PARAMS = [
  'page',
  'pageSize',
  'includeArchived',
  'search',
  'status',
  'priority',
  'technicianId',
  'scheduledDateFrom',
  'scheduledDateTo',
  'sortBy',
  'sortOrder',
] as const;

export async function GET(request: NextRequest) {
  const filteredParams = new URLSearchParams();
  for (const key of ALLOWED_JOB_LIST_PARAMS) {
    const val = request.nextUrl.searchParams.get(key);
    if (val !== null) {
      filteredParams.set(key, val);
    }
  }

  const queryString = filteredParams.toString();
  const result = await forwardJsonToBackend({
    path: queryString ? `/jobs?${queryString}` : '/jobs',
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const parsed = await readJsonObjectBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const result = await forwardJsonToBackend({
    path: '/jobs',
    method: 'POST',
    body: parsed.body,
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
