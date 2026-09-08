import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/require-admin';
import { getSupabase } from '@/lib/supabase';

const settingsSchema = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string(),
  notify_new_registrations: z.boolean(),
  notify_weekly_report: z.boolean(),
  notify_critical_errors: z.boolean(),
});

export async function GET() {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('system_settings')
    .select('*')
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

  const body = await request.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('system_settings')
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}
