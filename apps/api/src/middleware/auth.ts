import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../db/supabase.js';

export interface VerifiedCaller {
  userId: string;
  email?: string;
  isDemo: boolean;
}

export const DEMO_USER_UUID = '00000000-0000-4000-8000-000000000001';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toValidUserUuid(raw?: string | null): string {
  if (raw && UUID_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  return DEMO_USER_UUID;
}

export async function resolveCaller(
  request: FastifyRequest,
  fallbackUserId?: string,
): Promise<VerifiedCaller> {
  const authHeader = request.headers.authorization ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabase = getSupabaseAdmin();

  if (supabase && token && token !== 'demo-local-token') {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      const err = new Error('Unauthorized: invalid or expired session token');
      (err as Error & { statusCode?: number }).statusCode = 401;
      throw err;
    }
    return {
      userId: data.user.id,
      email: data.user.email,
      isDemo: false,
    };
  }

  if (supabase && env.NODE_ENV === 'production' && token !== 'demo-local-token') {
    const err = new Error('Unauthorized: missing bearer token');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  return {
    userId: toValidUserUuid(fallbackUserId),
    email: 'team@graviton.local',
    isDemo: true,
  };
}

export async function requireCaller(
  request: FastifyRequest,
  reply: FastifyReply,
  fallbackUserId?: string,
): Promise<VerifiedCaller | null> {
  try {
    return await resolveCaller(request, fallbackUserId);
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode ?? 401;
    await reply.status(status).send({
      error: err instanceof Error ? err.message : 'Unauthorized',
    });
    return null;
  }
}
