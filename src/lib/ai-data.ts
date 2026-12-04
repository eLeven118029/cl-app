// Everything about the signed-in user that the assistant may read: their teams, the sessions they
// played (with what each cost and what is still owed), and who still owes them for sessions they run.
// Read with the user's own login (RLS applies). Money is summed here, never by Gemini.
import { balance, fmt, type Payment } from './money';
import { BANKS } from './vietqr';

type Pay = Payment & { status: string };
export type MyTeam = { name: string; role: string; shuttles: { name: string; tube_price: number; active: boolean }[]; venues: { name: string; address: string | null; venue_prices?: { start_min: number; end_min: number; price_per_hour: number }[] }[] };
export type MyGame = {
  date: string; team: string; title: string; status: string; venue: string | null; host: string | null; runs: boolean;
  courts: { label: string; start_min: number; end_min: number }[]; total: number | null; payments: Pay[];
};
export type Owed = { date: string; team: string; title: string; people: { name: string; amount: number; claimed: boolean }[] };

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const day = (d: string) => `${d} (${WD[new Date(d + 'T00:00:00Z').getUTCDay()]})`;
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const STATUS: Record<string, string> = { open: 'đang mở đăng ký', locked: 'đã chốt danh sách, chưa tính tiền', closed: 'đã tính tiền', cancelled: 'đã hủy' };

/** Text block for the system prompt. `today` is YYYY-MM-DD in Vietnam time. */
export function formatMyData(teams: MyTeam[], games: MyGame[], owed: Owed[], today: string) {
  const monday = addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const month = today.slice(0, 7);
  const prevMonth = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 2, 1)).toISOString().slice(0, 7);
  const played = games.filter((g) => g.status !== 'cancelled');
  const sum = (from: string, to: string, label: string) => {
    const gs = played.filter((g) => g.date >= from && g.date <= to);
    const priced = gs.filter((g) => g.total != null);
    const open = gs.length - priced.length;
    return `- ${label} (${from} → ${to}): ${gs.length} buổi, tổng tiền ${fmt(priced.reduce((s, g) => s + (g.total ?? 0), 0))}${open ? ` (${open} buổi chưa tính tiền, chưa cộng)` : ''}`;
  };
  const last = (m: string) => addDays(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 10), -1);
  const debt = played.map((g) => ({ g, left: g.status === 'closed' && g.total != null ? balance(g.total, g.payments) : 0 }));
  const owe = debt.filter((x) => x.left > 0 && !x.g.runs);
  const back = debt.filter((x) => x.left < 0 && !x.g.runs);
  const owedSum = owed.reduce((s, o) => s + o.people.reduce((a, p) => a + p.amount, 0), 0);

  const lines = [
    'CÁC TEAM CỦA NGƯỜI DÙNG:',
    ...teams.map((t) => `- ${t.name} (vai trò ${t.role}). Cầu: ${t.shuttles.filter((s) => s.active).map((s) => `${s.name} ${fmt(s.tube_price)}/ống`).join(', ') || 'chưa có'}. Sân: ${t.venues.map((v) => v.name + (v.address ? ` (${v.address})` : '') + `: giá ${[...(v.venue_prices ?? [])].sort((a, b) => a.start_min - b.start_min).map((p) => `${hm(p.start_min)}–${hm(p.end_min)} ${fmt(p.price_per_hour)}/giờ`).join(', ') || 'chưa nhập'}`).join('; ') || 'chưa có'}.`),
    teams.length ? '' : '- (chưa vào team nào)',
    'TỔNG HỢP ĐÃ TÍNH SẴN (dùng đúng các số này, không tự cộng lại):',
    sum(monday, addDays(monday, 6), 'Tuần này'),
    sum(addDays(monday, -7), addDays(monday, -1), 'Tuần trước'),
    sum(`${month}-01`, last(month), 'Tháng này'),
    sum(`${prevMonth}-01`, last(prevMonth), 'Tháng trước'),
    `- Người dùng đang nợ: ${fmt(owe.reduce((s, x) => s + x.left, 0))} ở ${owe.length} buổi${owe.some((x) => x.g.payments.some((p) => p.status === 'claimed')) ? ' (có khoản đã báo chuyển, chờ người tổ chức xác nhận)' : ''}.`,
    back.length ? `- Người tổ chức còn phải trả lại người dùng: ${fmt(-back.reduce((s, x) => s + x.left, 0))} ở ${back.length} buổi.` : '',
    `- Người khác còn nợ người dùng (các buổi người dùng tổ chức): ${fmt(owedSum)}.`,
    '',
    'CÁC BUỔI NGƯỜI DÙNG ĐĂNG KÝ (mới nhất trước; ngày | team | tên | giờ, sân | người tổ chức | trạng thái | tiền của người dùng | còn nợ):',
    ...debt.concat(games.filter((g) => g.status === 'cancelled').map((g) => ({ g, left: 0 }))).sort((a, b) => b.g.date.localeCompare(a.g.date)).map(({ g, left }) => {
      const courts = g.courts.map((c) => `${c.label} ${hm(c.start_min)}–${hm(c.end_min)}`).join(', ');
      const claimed = g.payments.some((p) => p.status === 'claimed');
      return `${day(g.date)} | ${g.team} | ${g.title} | ${[g.venue, courts].filter(Boolean).join(', ') || '?'} | ${g.runs ? 'chính người dùng' : g.host ?? '?'} | ${STATUS[g.status] ?? g.status} | ${g.total != null ? fmt(g.total) : 'chưa tính'} | ${g.runs ? '-' : left > 0 ? `nợ ${fmt(left)}${claimed ? ' (đã báo chuyển)' : ''}` : left < 0 ? `được trả lại ${fmt(-left)}` : g.status === 'closed' ? 'đã trả đủ' : '-'}`;
    }),
    games.length ? '' : '(chưa đăng ký buổi nào)',
    'NGƯỜI CÒN NỢ NGƯỜI DÙNG (buổi người dùng tổ chức):',
    ...owed.map((o) => `${day(o.date)} | ${o.team} | ${o.title}: ${o.people.map((p) => `${p.name} ${p.amount > 0 ? `nợ ${fmt(p.amount)}` : `cần trả lại ${fmt(-p.amount)}`}${p.claimed ? ' (đã báo chuyển)' : ''}`).join('; ')}`),
    owed.length ? '' : '(không ai nợ)',
  ];
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
}

// ---- Everything else the user can see in the app, per team: members, polls, every recent session.
export type TeamSession = {
  title: string; play_date: string; status: string; start_min: number | null; end_min: number | null; lock_at: string | null;
  venues: { name: string } | null; host_id: string; session_cohosts: { user_id: string }[];
  session_courts: { label: string; start_min: number; end_min: number; est_price: number; actual_price: number | null }[];
  session_shuttles: { name: string; tube_price: number; qty: number }[];
  registrations: { user_id: string | null; guest_name: string | null; name_override: string | null; is_walkin: boolean;
    profiles: { display_name: string } | null; charges: { total: number } | { total: number }[] | null; payments: Pay[] }[];
};
export type TeamDetail = {
  name: string; members: { user_id: string; role: string; nickname: string | null; profiles: { display_name: string } | null }[];
  polls: { title: string; closed_at: string | null; poll_options: { day: string; part: string | null; start_min?: number | null; end_min?: number | null; poll_votes: { user_id: string | null; guest_name: string | null }[] }[] }[];
  sessions: TeamSession[];
};
const ROLE: Record<string, string> = { admin: 'quản trị', host: 'quyền Tạo buổi (host)', member: 'thành viên' };
const PART: Record<string, string> = { sang: 'sáng', chieu: 'chiều', toi: 'tối' };
type Reg = TeamSession['registrations'][number];
const total1 = (c: Reg['charges']) => (Array.isArray(c) ? c[0] : c)?.total ?? null;

/** Per-team block: members, latest polls with who voted, and every recent/upcoming session with people and money. */
export function formatTeams(teams: TeamDetail[], me: string) {
  return teams.map((t) => {
    const nick = new Map(t.members.map((m) => [m.user_id, m.nickname || m.profiles?.display_name || '?']));
    const who = (id: string | null) => (id === me ? 'người dùng' : nick.get(id ?? '') ?? '?');
    const reg = (r: Reg) => (r.user_id === me ? 'người dùng'
      : r.name_override || nick.get(r.user_id ?? '') || r.profiles?.display_name || (r.guest_name ? `${r.guest_name} (khách)` : '?'));
    const money = (s: TeamSession) => {
      const totals = [...new Set(s.registrations.map((r) => total1(r.charges)).filter((x): x is number => x != null))];
      const owe = s.registrations.map((r) => ({ r, left: balance(total1(r.charges) ?? 0, r.payments ?? []) }))
        .filter((x) => x.left !== 0 && x.r.user_id !== s.host_id);
      const list = owe.map((x) => `${reg(x.r)} ${x.left > 0 ? fmt(x.left) : `host trả lại ${fmt(-x.left)}`}${x.r.payments.some((p) => p.status === 'claimed') ? ' (đã báo chuyển)' : ''}`);
      return `tiền mỗi người ${totals.map(fmt).join(' / ') || '?'}; ${list.length ? `còn nợ: ${list.join(', ')}` : 'mọi người đã trả đủ'}`;
    };
    const sessions = t.sessions.map((s) => {
      const courtSum = s.session_courts.reduce((a, c) => a + (c.actual_price ?? c.est_price), 0);
      const n = s.registrations.length;
      const head = [
        `${day(s.play_date)}${s.start_min != null && s.end_min != null ? ` ${hm(s.start_min)}–${hm(s.end_min)}` : ''}`, s.title, s.venues?.name ?? 'chưa chọn sân',
        `host ${who(s.host_id)}${s.session_cohosts.length ? `, co-host ${s.session_cohosts.map((c) => who(c.user_id)).join(', ')}` : ''}`,
        STATUS[s.status] ?? s.status,
      ].join(' | ');
      const extra = [
        s.session_courts.length ? `sân: ${s.session_courts.map((c) => `${c.label} ${hm(c.start_min)}–${hm(c.end_min)} ${fmt(c.actual_price ?? c.est_price)}`).join(', ')} (tổng ${fmt(courtSum)})` : '',
        `${n} người đăng ký: ${s.registrations.map((r) => reg(r) + (r.is_walkin ? ' (thêm sau)' : '')).join(', ') || 'chưa có'}`,
        s.status === 'open' && n && courtSum ? `tạm tính tiền sân mỗi người ~${fmt(courtSum / n)}` : '',
        s.status === 'open' && s.lock_at ? `tự chốt danh sách lúc ${new Date(Date.parse(s.lock_at) + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')}` : '',
        s.session_shuttles.length ? `cầu đã dùng: ${s.session_shuttles.map((x) => `${x.name} ${x.qty} quả (${fmt(x.tube_price)}/ống)`).join(', ')}` : '',
        s.status === 'closed' ? money(s) : '',
      ].filter(Boolean).join('; ');
      return `  - ${head}. ${extra}`;
    });
    const polls = t.polls.map((p) => `  - "${p.title}" (${p.closed_at ? 'đã đóng' : 'đang mở'}): ${[...p.poll_options].sort((a, b) => a.day.localeCompare(b.day)).map((o) =>
      `${day(o.day)}${o.part ? ' ' + (PART[o.part] ?? o.part) : o.start_min != null && o.end_min != null ? ` ${hm(o.start_min)}–${hm(o.end_min)}` : ''}: ${o.poll_votes.length} người${o.poll_votes.length ? ` (${o.poll_votes.map((v) => (v.user_id ? who(v.user_id) : v.guest_name ?? '?')).join(', ')})` : ''}`).join('; ')}`);
    return [
      `TEAM ${t.name}:`,
      `- Thành viên (${t.members.length}): ${t.members.map((m) => `${who(m.user_id)} (${ROLE[m.role] ?? m.role})`).join(', ')}`,
      '- Vote lịch (5 vote mới nhất):', ...(polls.length ? polls : ['  (chưa có)']),
      '- Buổi (60 ngày gần đây và sắp tới, mới nhất trước):', ...(sessions.length ? sessions : ['  (chưa có)']),
    ].join('\n');
  }).join('\n\n');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sb = any;
export async function loadMyData(sb: Sb, userId: string, today: string) {
  const from = new Date(Date.parse(today) - 60 * 864e5).toISOString().slice(0, 10);
  const [teams, regs, hosted, profile] = await Promise.all([
    sb.from('team_members').select('role, teams(id, name, shuttles(name, tube_price, active), venues(name, address, venue_prices(start_min, end_min, price_per_hour)), team_members(user_id, role, nickname, profiles(display_name)), polls(title, created_at, closed_at, poll_options(*, poll_votes(user_id, guest_name))))').eq('user_id', userId),
    sb.from('registrations')
      .select('sessions!inner(id, title, play_date, status, host_id, teams(name), venues(name), profiles!sessions_host_id_fkey(display_name), session_courts(label, start_min, end_min), session_cohosts(user_id)), charges(total), payments(amount, kind, status, method)')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(60),
    sb.from('sessions')
      .select('play_date, title, teams(name), registrations(user_id, guest_name, name_override, profiles!registrations_user_id_fkey(display_name), charges(total), payments(amount, kind, status, method))')
      .eq('host_id', userId).eq('status', 'closed').order('play_date', { ascending: false }).limit(20),
    sb.from('profiles').select('display_name, bank_bin, bank_acc, bank_holder').eq('id', userId).maybeSingle(),
  ]);
  for (const r of [teams, regs, hosted, profile]) if (r.error) console.error('ai-data', r.error.message);
  type T = { role: string; teams: Omit<MyTeam, 'role'> };
  type R = { sessions: { title: string; play_date: string; status: string; host_id: string; teams: { name: string }; venues: { name: string } | null; profiles: { display_name: string } | null;
    session_courts: MyGame['courts']; session_cohosts: { user_id: string }[] }; charges: { total: number } | { total: number }[] | null; payments: Pay[] };
  type H = { play_date: string; title: string; teams: { name: string }; registrations: { user_id: string | null; guest_name: string | null; name_override: string | null;
    profiles: { display_name: string } | null; charges: { total: number } | { total: number }[] | null; payments: Pay[] }[] };
  const one = (c: R['charges']) => (Array.isArray(c) ? c[0] : c)?.total ?? null;
  const games: MyGame[] = ((regs.data ?? []) as R[]).map((r) => ({
    date: r.sessions.play_date, team: r.sessions.teams?.name ?? '', title: r.sessions.title, status: r.sessions.status,
    venue: r.sessions.venues?.name ?? null, host: r.sessions.profiles?.display_name ?? null,
    runs: r.sessions.host_id === userId || r.sessions.session_cohosts.some((c) => c.user_id === userId),
    courts: r.sessions.session_courts ?? [], total: one(r.charges), payments: r.payments ?? [],
  }));
  const owed: Owed[] = ((hosted.data ?? []) as H[]).map((s) => ({
    date: s.play_date, team: s.teams?.name ?? '', title: s.title,
    people: s.registrations.filter((r) => r.user_id !== userId).map((r) => ({
      name: r.name_override || r.profiles?.display_name || r.guest_name || '?',
      amount: balance(one(r.charges) ?? 0, r.payments ?? []),
      claimed: (r.payments ?? []).some((p) => p.status === 'claimed'),
    })).filter((p) => p.amount !== 0),
  })).filter((s) => s.people.length);
  const myTeams = ((teams.data ?? []) as T[]).filter((t) => t.teams).map((t) => ({ ...t.teams, role: t.role }));
  type TT = { teams: { id: string; name: string; team_members: TeamDetail['members']; polls: (TeamDetail['polls'][number] & { created_at: string })[] } | null };
  const tlist = ((teams.data ?? []) as TT[]).flatMap((t) => (t.teams ? [t.teams] : []));
  const ses = tlist.length ? await sb.from('sessions')
    .select('team_id, title, play_date, status, start_min, end_min, lock_at, host_id, venues(name), session_cohosts(user_id), session_courts(label, start_min, end_min, est_price, actual_price), session_shuttles(name, tube_price, qty), registrations(user_id, guest_name, name_override, is_walkin, profiles!registrations_user_id_fkey(display_name), charges(total), payments(amount, kind, status, method))')
    .in('team_id', tlist.map((t) => t.id)).gte('play_date', from).order('play_date', { ascending: false }).limit(80) : { data: [], error: null };
  if (ses.error) console.error('ai-data', ses.error.message);
  const detail: TeamDetail[] = tlist.map((t) => ({
    name: t.name, members: t.team_members ?? [],
    polls: [...(t.polls ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5),
    sessions: ((ses.data ?? []) as (TeamSession & { team_id: string })[]).filter((s) => s.team_id === t.id),
  }));
  const p = profile.data as { display_name: string; bank_bin: string | null; bank_acc: string | null; bank_holder: string | null } | null;
  // Only the last 4 digits of the account number go to Gemini.
  const bank = p?.bank_bin ? `${BANKS.find((b) => b[0] === p.bank_bin)?.[1] ?? p.bank_bin}, số tài khoản đuôi ${p.bank_acc?.slice(-4) ?? '?'}, chủ tài khoản ${p.bank_holder ?? '?'}` : 'chưa nhập';
  return [`NGƯỜI DÙNG: tên ${p?.display_name ?? '?'}; tài khoản nhận tiền: ${bank}.`, formatMyData(myTeams, games, owed, today), '', 'CHI TIẾT TỪNG TEAM:', formatTeams(detail, userId)].join('\n');
}

