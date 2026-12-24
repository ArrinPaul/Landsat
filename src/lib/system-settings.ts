import { getSupabase } from '@/lib/supabase';

type Maintenance = { enabled: boolean; message: string };

const OFF: Maintenance = { enabled: false, message: '' };
const REMEMBER_MS = 10_000;
/** Every page waits for this check, so a slow database must not slow the whole site. */
const WAIT_MS = 1_500;

let known: { value: Maintenance; until: number } | null = null;

/** Off when the setting cannot be read, so a database problem never locks everyone out. */
export async function getMaintenance(): Promise<Maintenance> {
  if (known && Date.now() < known.until) return known.value;
  const value = await Promise.race([
    readMaintenance().catch(() => OFF),
    new Promise<Maintenance>((resolve) => setTimeout(resolve, WAIT_MS, OFF)),
  ]);
  known = { value, until: Date.now() + REMEMBER_MS };
  return value;
}

async function readMaintenance(): Promise<Maintenance> {
  const { data } = await getSupabase()
    .from('system_settings')
    .select('maintenance_mode, maintenance_message')
    .eq('id', 1)
    .maybeSingle();
  return data?.maintenance_mode === true
    ? { enabled: true, message: data.maintenance_message ?? '' }
    : OFF;
}
