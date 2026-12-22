import { isRateLimited } from '@/ai/rate-limiter';
import { getSupabase } from '@/lib/supabase';

/**
 * Counts one hit against a limit shared by every server instance and returns
 * whether the caller is still within it. If the database cannot answer, falls
 * back to this process's own counter rather than having no limit.
 */
export async function withinRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('hit_rate_limit', {
    p_key: key,
    p_max: maxRequests,
    p_window_seconds: windowSeconds,
  });
  if (!error && typeof data === 'boolean') return data;

  console.error('Shared rate limit unavailable, using local counter:', error?.message);
  return !isRateLimited(key, { maxRequests, windowMs: windowSeconds * 1000 });
}

/**
 * The visitor's address. Render's proxy sets cf-connecting-ip itself, whereas a
 * client can put anything at the front of x-forwarded-for.
 */
export function clientIp(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip')?.trim() ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '0.0.0.0'
  );
}
