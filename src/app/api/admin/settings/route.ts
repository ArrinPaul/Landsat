import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/require-admin';
import { getSupabase } from '@/lib/supabase';

const settingsSchema = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string().max(500),
});

export async function GET() {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('system_settings')
    .select('maintenance_mode, maintenance_message')
    .eq('id', 1)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}

export async function PUT(request: Request) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const body = await request.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('system_settings')
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('maintenance_mode, maintenance_message')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}
