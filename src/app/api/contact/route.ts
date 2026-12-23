import { NextResponse } from 'next/server';
import { z } from 'zod';
import { emailSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { clientIp, withinRateLimit } from '@/lib/rate-limit';
import { getSupabase } from '@/lib/supabase';

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  phone: z.string().trim().max(30).optional(),
  message: z.string().trim().min(1).max(5000),
});

export async function POST(req: Request) {
  const parsed = await parseBody(req, contactSchema);
  if ('response' in parsed) return parsed.response;

  if (!(await withinRateLimit(`contact:ip:${clientIp(req.headers)}`, 5, 60 * 60))) {
    return NextResponse.json(
      { error: 'Too many messages. Please try again later.' },
      { status: 429 }
    );
  }
  const { error } = await getSupabase().from('contact_messages').insert(parsed.data);
  if (error) {
    console.error('Contact message not saved:', error.message);
    return NextResponse.json({ error: 'Your message could not be sent.' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
