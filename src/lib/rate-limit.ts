import { isRateLimited } from '@/ai/rate-limiter';
import { collection } from '@/lib/db';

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
  try {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + windowSeconds * 1000);
    const running = { $gt: ['$expires_at', now] };
    // One atomic step, so simultaneous requests cannot slip past the limit.
    const row = await (
      await collection('rate_limits')
    ).findOneAndUpdate(
      { _id: key },
      [
        {
          $set: {
            count: { $cond: [running, { $add: ['$count', 1] }, 1] },
            expires_at: { $cond: [running, '$expires_at', windowEnd] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' }
    );
    return row !== null && row.count <= maxRequests;
  } catch (error: unknown) {
    console.error('Shared rate limit unavailable, using local counter:', error);
    return !isRateLimited(key, { maxRequests, windowMs: windowSeconds * 1000 });
  }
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
