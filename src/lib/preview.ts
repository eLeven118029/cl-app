import { createClient } from '@supabase/supabase-js';
import type { Metadata } from 'next';
import { courtEstimate, fmt } from './money';
import { fmtDate, fmtWhen, optTime, sessionTime } from './format';
import type { Status } from './types';

/** Link previews (Zalo, Messenger…): what a shared link shows before anyone opens it.
 *  Server-side only; reads the same public RPCs the guest pages use, so nothing private leaks
 *  (no money per person, no bank details). */

export type Kind = 'b' | 'v' | 'moi';
type Team = { name: string; avatar: string | null };
export type Preview =
  | { kind: 'b'; team: Team; title: string; custom: boolean; date: string; time: string; when: string; venue: string | null; status: Status; names: string[]; est: number }
  | { kind: 'v'; team: Team; title: string; closed: boolean; voters: number; options: { label: string; count: number }[] }
  | { kind: 'moi'; team: Team; count: number | null; names: string[] };

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
const avatarUrl = (path?: string | null) => (path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/shuttles/${path}` : null);

type Pub = {
  session: { team_id: string; title: string; play_date: string; status: Status; start_min: number | null; end_min: number | null };
  team_name: string; venue: { name: string } | null;
  courts: { start_min: number; end_min: number; est_price: number; actual_price: number | null }[];
  regs: { name: string; is_guest: boolean }[];
};
type Poll = { poll: { team_id: string; title: string; closed_at?: string | null }; team_name: string; options: { day: string; part: string | null; start_min?: number | null; end_min?: number | null; votes: { name: string }[] }[] };

/** Team photo (migration 0007); none before it runs. */
async function teamAvatar(sb: ReturnType<typeof db>, teamId: string) {
  const { data, error } = await sb.rpc('team_avatar', { p_team: teamId });
  return error ? null : avatarUrl(data as string | null);
}

export async function loadPreview(kind: Kind, token: string): Promise<Preview | null> {
  if (!/^[\w-]{6,64}$/.test(token)) return null;
  const sb = db();
  if (kind === 'b') {
    const { data } = await sb.rpc('public_session', { p_token: token, p_device: null });
    const p = data as Pub | null;
    if (!p?.session) return null;
    const s = p.session;
    const courtSum = p.courts.reduce((t, c) => t + (c.actual_price ?? c.est_price), 0);
    // Members first, then guests: same order as the session page.
    const names = [...p.regs.filter((r) => !r.is_guest), ...p.regs.filter((r) => r.is_guest)].map((r) => r.name);
    const time = sessionTime(s, p.courts);
    return {
      kind, team: { name: p.team_name, avatar: await teamAvatar(sb, s.team_id) }, title: s.title, custom: isCustomTitle(s.title),
      date: fmtDate(s.play_date), time, when: fmtWhen(s.play_date, time),
      venue: p.venue?.name ?? null, status: s.status, names, est: s.status === 'open' ? courtEstimate(courtSum, names.length) : 0,
    };
  }
  if (kind === 'v') {
    const { data } = await sb.rpc('public_poll', { p_token: token });
    const p = data as Poll | null;
    if (!p?.poll) return null;
    const voters = new Set(p.options.flatMap((o) => o.votes.map((v) => v.name))).size;
    return {
      kind, team: { name: p.team_name, avatar: await teamAvatar(sb, p.poll.team_id) }, title: p.poll.title, closed: !!p.poll.closed_at, voters,
      options: p.options.map((o) => ({ label: `${fmtDate(o.day)}${optTime(o) ? ` · ${optTime(o)}` : ''}`, count: o.votes.length })),
    };
  }
  // Invite: invite_preview (migration 0007) adds members; fall back to invite_info before it runs.
  const full = await sb.rpc('invite_preview', { p_token: token });
  if (!full.error) {
    const d = full.data as { valid: boolean; team_name: string; avatar_path: string | null; count: number; names: string[] } | null;
    return d?.valid ? { kind, team: { name: d.team_name, avatar: avatarUrl(d.avatar_path) }, count: d.count, names: d.names ?? [] } : null;
  }
  const { data } = await sb.rpc('invite_info', { p_token: token });
  const i = (data as { team_name: string; valid: boolean }[] | null)?.[0];
  return i?.valid ? { kind, team: { name: i.team_name, avatar: null }, count: null, names: [] } : null;
}

/** False for names like "Tối thứ 5" (autoTitle), which only repeat the date. */
export const isCustomTitle = (t: string) => !/^(sáng|chiều|tối) (thứ [2-7]|chủ nhật)$/i.test(t.trim());

/** "Hùng, Lan, Tuấn và 5 người khác" */
export const nameList = (names: string[], max = 6) =>
  names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} và ${names.length - max} người khác`;

export const STATUS_LABEL: Record<Status, string> = { open: 'Đang mở', locked: 'Đã chốt danh sách', closed: 'Đã tính tiền', cancelled: 'Đã hủy' };

/** Title and description: shown next to the image, and alone where a chat app shows no image. */
export function previewText(p: Preview | null): { title: string; description: string } {
  if (!p) return { title: 'CL', description: 'Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.' };
  if (p.kind === 'b') {
    const bits = [p.when, p.venue, STATUS_LABEL[p.status]].filter(Boolean).join(' · ');
    const who = p.names.length ? `${p.names.length} người đã đăng ký: ${nameList(p.names)}.` : 'Chưa ai đăng ký.';
    return { title: p.title, description: `${bits}. ${who}${p.est ? ` Tạm tính sân ~${fmt(p.est)}/người.` : ''}` };
  }
  if (p.kind === 'v') {
    const max = Math.max(0, ...p.options.map((o) => o.count));
    const top = max > 0 ? p.options.filter((o) => o.count === max).map((o) => o.label).join(', ') : '';
    return {
      title: `${p.title}${p.closed ? ' (đã đóng)' : ''}`,
      description: `${p.team.name} · ${p.voters} người đã vote${top ? `. Đông nhất: ${top}` : ''}.${p.closed ? '' : ' Bấm để chọn ngày bạn đi được.'}`,
    };
  }
  return {
    title: `Vào team ${p.team.name}`,
    description: `${p.count != null ? `${p.count} thành viên${p.names.length ? `: ${nameList(p.names)}` : ''}. ` : ''}Bấm để vào team trên CL.`,
  };
}

/** Metadata for a shared page. v = the code added at share time, so chat apps fetch a fresh image. */
export async function previewMeta(kind: Kind, token: string, v?: string): Promise<Metadata> {
  const { title, description } = previewText(await loadPreview(kind, token));
  const image = { url: `/og/${kind}/${token}${v ? `?v=${encodeURIComponent(v)}` : ''}`, width: 1200, height: 630, alt: title };
  return {
    title, description,
    openGraph: { title, description, images: [image], type: 'website', siteName: 'CL', locale: 'vi_VN' },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}
