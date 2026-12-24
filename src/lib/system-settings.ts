import { getSupabase } from '@/lib/supabase';

/** Off when the setting cannot be read, so a database problem never locks everyone out. */
export async function getMaintenance(): Promise<{ enabled: boolean; message: string }> {
  try {
    const { data } = await getSupabase()
      .from('system_settings')
      .select('maintenance_mode, maintenance_message')
      .eq('id', 1)
      .maybeSingle();
    return { enabled: data?.maintenance_mode === true, message: data?.maintenance_message ?? '' };
  } catch {
    return { enabled: false, message: '' };
  }
}
