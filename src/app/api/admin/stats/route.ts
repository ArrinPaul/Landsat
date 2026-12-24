import { NextResponse } from 'next/server';
import { listAccountEvents } from '@/lib/profile-store';
import { requireAdmin } from '@/lib/require-admin';
import { collection } from '@/lib/db';

export async function GET() {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const users = await collection('users');
  const [total, onboarded, adminCount, recentUsers, recentEvents] = await Promise.all([
    users.countDocuments(),
    users.countDocuments({ onboarding_completed: true }),
    users.countDocuments({ role: 'admin' }),
    users
      .find({}, { projection: { created_at: 1 } })
      .sort({ created_at: -1 })
      .limit(500)
      .toArray(),
    listAccountEvents({}, 0, 5),
  ]);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const dayBuckets = new Map<string, number>();
  for (const row of recentUsers) {
    const date = row.created_at;
    if (date < thirtyDaysAgo) continue;
    const key = date.toISOString().slice(0, 10);
    dayBuckets.set(key, (dayBuckets.get(key) ?? 0) + 1);
  }

  const registrationsByDay = Array.from(dayBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  const newLast7Days = recentUsers.filter((row) => {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    return row.created_at >= sevenDaysAgo;
  }).length;

  return NextResponse.json({
    totalUsers: total,
    onboardedUsers: onboarded,
    incompleteOnboarding: Math.max(total - onboarded, 0),
    onboardingCompletionRate: total > 0 ? Math.round((onboarded / total) * 100) : 0,
    adminCount,
    newLast7Days,
    registrationsByDay,
    recentEvents,
  });
}
