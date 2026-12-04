import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '@/lib/vapid';

// Sends one queued event (migration 0017). Called by the database (pg_net) with the queue id only:
// push_take hands out each event once, so a replayed or guessed id sends nothing.
export const maxDuration = 30;

export async function POST(req: Request) {
  const { id } = await req.json().catch(() => ({}));
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY, vapid = process.env.VAPID_PRIVATE_KEY;
  if (!Number.isInteger(id) || !key || !vapid) return new Response(null, { status: 400 });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('push_take', { p_id: id });
  if (error) return new Response(null, { status: 500 });

  webpush.setVapidDetails('https://cl-app-brown.vercel.app', VAPID_PUBLIC_KEY, vapid);
  type Row = { endpoint: string; p256dh: string; auth: string; title: string; body: string; url: string; tag: string };
  const dead: string[] = [];
  await Promise.all((data as Row[] ?? []).map((m) =>
    webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
      JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }), { TTL: 86400, urgency: 'high' })
      .catch((e: { statusCode?: number }) => { if (e.statusCode === 404 || e.statusCode === 410) dead.push(m.endpoint); })));
  // The phone turned notifications off or the app was removed.
  if (dead.length) await db.from('push_subs').delete().in('endpoint', dead);
  return Response.json({ sent: (data?.length ?? 0) - dead.length });
}
