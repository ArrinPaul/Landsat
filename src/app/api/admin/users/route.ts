import { NextResponse } from 'next/server';
import { parsePage } from '@/lib/api';
import { requireAdmin } from '@/lib/require-admin';
import type { Filter } from 'mongodb';
import { collection, withId, type UserDoc } from '@/lib/db';

const PAGE_SIZE = 20;

export async function GET(req: Request) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const url = new URL(req.url);
  const search = url.searchParams.get('search')?.trim() ?? '';
  const role = url.searchParams.get('role') ?? '';
  const onboarding = url.searchParams.get('onboarding') ?? '';
  const page = parsePage(url);

  const filter: Filter<UserDoc> = {};
  if (search) {
    // Escaped: the text is searched for as typed, never run as a pattern.
    const text = {
      $regex: search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
    filter.$or = [{ name: text }, { email: text }];
  }
  if (role === 'viewer' || role === 'analyst' || role === 'admin') filter.role = role;
  if (onboarding === 'complete') filter.onboarding_completed = true;
  if (onboarding === 'incomplete') filter.onboarding_completed = false;

  const users = await collection('users');
  const [rows, total] = await Promise.all([
    users
      .find(filter, { projection: { password_hash: 0, session_version: 0 } })
      .sort({ created_at: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .toArray(),
    users.countDocuments(filter),
  ]);

  return NextResponse.json({
    users: rows.map(withId),
    page,
    pageSize: PAGE_SIZE,
    total,
    totalPages: Math.max(Math.ceil(total / PAGE_SIZE), 1),
  });
}
