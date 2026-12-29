import { NextResponse } from 'next/server';
import { parsePage } from '@/lib/api';
import { requireAdmin } from '@/lib/require-admin';
import { collection } from '@/lib/db';
import { listAccountEvents } from '@/lib/profile-store';

export async function GET(req: Request) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const url = new URL(req.url);
  const page = parsePage(url);
  const limit = 50;
  const offset = (page - 1) * limit;

  const type = url.searchParams.get('type');
  const filter = type && type !== 'all' ? { event_type: type } : {};
  const [events, total] = await Promise.all([
    listAccountEvents(filter, offset, limit),
    (await collection('account_events')).countDocuments(filter),
  ]);

  return NextResponse.json({
    events,
    total,
    totalPages: Math.ceil(total / limit),
  });
}
