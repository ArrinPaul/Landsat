import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/require-admin';
import { collection } from '@/lib/db';

const settingsSchema = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string().max(500),
});

export async function GET() {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const saved = await (await collection('system_settings')).findOne({ _id: 'settings' });
  return NextResponse.json({
    maintenance_mode: saved?.maintenance_mode ?? false,
    maintenance_message: saved?.maintenance_message ?? '',
  });
}

export async function PUT(request: Request) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  await (
    await collection('system_settings')
  ).updateOne(
    { _id: 'settings' },
    { $set: { ...parsed.data, updated_at: new Date() } },
    { upsert: true }
  );
  return NextResponse.json(parsed.data);
}
