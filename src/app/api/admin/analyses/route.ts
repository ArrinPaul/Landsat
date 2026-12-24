import { NextResponse } from 'next/server';
import { parsePage } from '@/lib/api';
import { requireAdmin } from '@/lib/require-admin';
import { collection, withId } from '@/lib/db';

const JOB_STATUSES = ['pending', 'completed', 'error'] as const;

export async function GET(req: Request) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const url = new URL(req.url);
  const page = parsePage(url);
  const limit = 50;
  const offset = (page - 1) * limit;

  const status = JOB_STATUSES.find((known) => known === url.searchParams.get('status'));
  const filter = status ? { status } : {};
  const jobs = await collection('analysis_jobs');
  const [rows, total] = await Promise.all([
    // Without the results, which are large and not shown in this list.
    jobs
      .find(filter, { projection: { data: 0 } })
      .sort({ created_at: -1 })
      .skip(offset)
      .limit(limit)
      .toArray(),
    jobs.countDocuments(filter),
  ]);

  return NextResponse.json({
    jobs: rows.map(withId),
    total,
    totalPages: Math.ceil(total / limit),
  });
}
