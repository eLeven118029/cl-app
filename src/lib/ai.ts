// AI assistant: shared between the server route (app/api/ai) and the chat sheet.
// Gemini only reads the request and fills a fixed JSON shape; this file checks that shape against
// the team's real data and turns it into "open this screen with these fields filled". Nothing saves.

export type Role = 'admin' | 'host' | 'member';

/** What Gemini answers (responseSchema in the route mirrors this). */
export type AiAnswer = {
  reply: string;
  action: 'none' | 'open' | 'bank' | 'create_session' | 'create_poll' | 'create_team' | 'close_session' | 'venue_prices';
  screen?: string | null;
  session_id?: string | null;
  bank_name?: string | null; bank_acc?: string | null; bank_holder?: string | null;
  title?: string | null; date?: string | null; start?: string | null; end?: string | null;
  venue_name?: string | null; courts?: { label: string; start?: string | null; end?: string | null }[] | null; cohosts?: string[] | null;
  days?: { date: string; split?: boolean | null; parts?: string[] | null; start?: string | null; end?: string | null }[] | null;
  team_name?: string | null;
  shuttles?: { name: string; qty: number }[] | null; court_total?: number | null; add_people?: string[] | null;
  address?: string | null; prices?: { start: string; end: string; price: number }[] | null;
};

/** What the team looks like to the assistant (read with the user's own login, so RLS applies). */
export type AiContext = {
  role: Role | null;
  teamName: string | null;
  venues: { id: string; name: string }[];
  shuttles: { id: string; name: string }[];
  members: { user_id: string; name: string }[];
  sessions: { id: string; title: string; play_date: string; status: string; runs: boolean }[];
  banks: [string, string][];
};

export type Draft =
  | { kind: 'bank'; bin: string; acc: string; holder: string }
  | { kind: 'session'; title?: string; date?: string; start?: string; end?: string; venueId?: string; courts?: { label: string; start: string; end: string }[]; cohosts?: string[] }
  | { kind: 'poll'; title?: string; days: PollDay[] }
  | { kind: 'team'; name: string }
  | { kind: 'close'; qty: Record<string, number>; courtTotal?: number; addPeople?: string[] }
  | { kind: 'venue'; name?: string; address?: string; prices: { start: string; end: string; price: number }[] };

/** One day of a poll: no parts and no times = the whole day. */
export type PollDay = { date: string; parts: string[]; times: { start: string; end: string }[] };
const PART_NAME: Record<string, string> = { sang: 'sáng', chieu: 'chiều', toi: 'tối' };

export type Nav = { url: string; draft?: Draft; summary: string[]; label: string };
export type AiResult = { reply: string; nav?: Nav; left?: number };

// ---- Bank account numbers never reach Gemini (free tier may use prompts for training).
const LONG_NUMBER = /\d(?:[\d .-]{6,}\d)/g; // 8+ characters of digits/spaces: account or phone numbers
export function maskNumbers(text: string, found: string[]) {
  return text.replace(LONG_NUMBER, (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 8) return m; // money like 320.000 stays
    found.push(digits);
    return `[SỐ${found.length}]`;
  });
}
export const unmask = (s: string, found: string[]) => s.replace(/\[SỐ(\d+)\]/g, (m, i) => found[Number(i) - 1] ?? m);

// ---- Helpers
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Loose name match: "cau giay" finds "Sân Cầu Giấy"; exact wins over partial. */
export function findByName<T extends { name: string }>(list: T[], q?: string | null): T | undefined {
  if (!q) return undefined;
  const n = norm(q);
  if (!n) return undefined;
  return list.find((x) => norm(x.name) === n) ?? list.find((x) => norm(x.name).includes(n) || n.includes(norm(x.name)));
}
const HHMM = /^([01]?\d|2[0-4]):([0-5]\d)$/;
const time = (s?: string | null) => {
  const m = s?.trim().match(HHMM);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (s?: string | null) => (s && DATE.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined);
const WD = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const showDate = (d: string) => { const x = new Date(d + 'T00:00:00'); return `${WD[x.getDay()]}, ${d.slice(8)}/${d.slice(5, 7)}`; };
const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
const canHost = (r: Role | null) => r === 'admin' || r === 'host';

const SCREENS: Record<string, [string, string]> = {
  buoi: ['/buoi', 'Danh sách buổi'], vote: ['/buoi?tab=polls', 'Vote lịch'], team: ['/team', 'Thành viên team'],
  san_cau: ['/team?tab=courts', 'Sân và cầu'], link: ['/team/link', 'Link mời'], toi: ['/toi', 'Của tôi'],
  no: ['/toi', 'Nợ của bạn'], ngan_hang: ['/toi/ngan-hang', 'Tài khoản nhận tiền'], tao_team: ['/team/tao', 'Tạo team'],
};
const SESSION_SCREENS: Record<string, [string, string]> = { session: ['', 'Chi tiết buổi'], thu_tien: ['/thu-tien', 'Thu tiền'], nhat_ky: ['/nhat-ky', 'Nhật ký buổi'] };

const no = (reply: string): AiResult => ({ reply });

/** Turn Gemini's answer into a checked navigation. Anything it can't back with real data is dropped. */
export function toResult(a: AiAnswer, c: AiContext, found: string[]): AiResult {
  const reply = unmask(a.reply || '', found).trim() || 'Mình chưa hiểu, bạn nói rõ hơn nhé.';
  const needTeam = 'Bạn chưa ở team nào. Tạo team hoặc mở link mời trước nhé.';
  const notHost = 'Việc này chỉ quản trị hoặc host làm được. Nhờ quản trị cấp quyền host cho bạn nhé.';
  const session = c.sessions.find((s) => s.id === a.session_id);

  switch (a.action) {
    case 'open': {
      if (a.screen && SCREENS[a.screen]) {
        const [url, label] = SCREENS[a.screen];
        return { reply, nav: { url, summary: [], label: `Mở ${label}` } };
      }
      if (a.screen && SESSION_SCREENS[a.screen] && session) {
        const [suffix, label] = SESSION_SCREENS[a.screen];
        return { reply, nav: { url: `/buoi/${session.id}${suffix}`, summary: [`${session.title} · ${showDate(session.play_date)}`], label: `Mở ${label}` } };
      }
      return no(reply);
    }
    case 'bank': {
      const bank = findByName(c.banks.map(([bin, name]) => ({ bin, name })), a.bank_name);
      const acc = unmask(a.bank_acc ?? '', found).replace(/\D/g, '');
      const holder = (a.bank_holder ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'D').toUpperCase().trim();
      if (!bank && !acc) return no(reply);
      return { reply, nav: {
        url: '/toi/ngan-hang', label: 'Mở và kiểm tra',
        draft: { kind: 'bank', bin: bank?.bin ?? '', acc, holder },
        summary: [`Ngân hàng: ${bank?.name ?? 'chưa rõ, bạn chọn giúp'}`, acc && `Số tài khoản: ${acc}`, holder && `Chủ tài khoản: ${holder}`].filter(Boolean) as string[],
      } };
    }
    case 'create_session': {
      if (!c.teamName) return no(needTeam);
      if (!canHost(c.role)) return no(notHost);
      const venue = findByName(c.venues, a.venue_name);
      const start = time(a.start), end = time(a.end);
      const courts = (a.courts ?? []).filter((x) => x?.label?.trim()).slice(0, 12)
        .map((x) => ({ label: x.label.trim(), start: time(x.start) ?? start ?? '19:00', end: time(x.end) ?? end ?? '21:00' }));
      const cohosts = (a.cohosts ?? []).map((n) => findByName(c.members, n)?.user_id).filter((x): x is string => !!x);
      const d = date(a.date);
      const draft: Draft = { kind: 'session', title: a.title?.trim() || undefined, date: d, start, end, venueId: venue?.id, courts: courts.length ? courts : undefined, cohosts: cohosts.length ? cohosts : undefined };
      const summary = [
        [d && showDate(d), start && end ? `${start}–${end}` : start].filter(Boolean).join(' · '),
        venue ? `${venue.name}${courts.length ? ` · ${courts.map((x) => x.label).join(', ')}` : ''}` : a.venue_name ? `Chưa có địa điểm "${a.venue_name}" trong team` : '',
        cohosts.length ? `Co-host: ${cohosts.map((id) => c.members.find((m) => m.user_id === id)!.name).join(', ')}` : '',
      ].filter(Boolean);
      return { reply, nav: { url: '/buoi/moi', label: 'Mở và kiểm tra', draft, summary } };
    }
    case 'create_poll': {
      if (!c.teamName) return no(needTeam);
      if (!canHost(c.role)) return no(notHost);
      const days = (a.days ?? []).flatMap((x): PollDay[] => {
        const d = date(x.date);
        if (!d) return [];
        const parts = x.split ? Object.keys(PART_NAME) : (x.parts ?? []).filter((p) => p in PART_NAME);
        const start = time(x.start), end = time(x.end);
        return [{ date: d, parts: [...new Set(parts)], times: start && end && end > start ? [{ start, end }] : [] }];
      });
      if (!days.length) return no(reply);
      return { reply, nav: {
        url: '/vote/moi', label: 'Mở và kiểm tra', draft: { kind: 'poll', title: a.title?.trim() || undefined, days },
        summary: days.map((x) => [showDate(x.date), [...x.parts.map((p) => PART_NAME[p]), ...x.times.map((t) => `${t.start}–${t.end}`)].join(' / ')].filter(Boolean).join(' · ')),
      } };
    }
    case 'create_team': {
      const name = a.team_name?.trim();
      if (!name) return no(reply);
      return { reply, nav: { url: '/team/tao', label: 'Mở và kiểm tra', draft: { kind: 'team', name: name.slice(0, 60) }, summary: [`Tên team: ${name}`] } };
    }
    case 'close_session': {
      if (!session) return no(reply);
      if (!session.runs && c.role !== 'admin') return no('Chỉ host hoặc co-host của buổi này tính tiền được.');
      if (session.status === 'cancelled') return no('Buổi này đã hủy, không tính tiền được.');
      const qty: Record<string, number> = {};
      const lines: string[] = [];
      for (const s of a.shuttles ?? []) {
        const sh = findByName(c.shuttles, s.name);
        const n = Math.round(Number(s.qty));
        if (sh && n > 0 && n < 1000) { qty[sh.id] = (qty[sh.id] ?? 0) + n; lines.push(`${sh.name}: ${n} quả`); }
      }
      const courtTotal = a.court_total && a.court_total > 0 && a.court_total < 1e8 ? Math.round(a.court_total) : undefined;
      if (courtTotal) lines.push(`Tiền sân: ${vnd(courtTotal)}`);
      const addPeople = (a.add_people ?? []).map((n) => n.trim()).filter(Boolean).slice(0, 10);
      if (addPeople.length) lines.push(`Cần thêm: ${addPeople.join(', ')}`);
      return { reply, nav: {
        url: `/buoi/${session.id}/chot`, label: 'Mở và kiểm tra',
        draft: { kind: 'close', qty, courtTotal, addPeople: addPeople.length ? addPeople : undefined },
        summary: [`${session.title} · ${showDate(session.play_date)}`, ...lines],
      } };
    }
    case 'venue_prices': {
      if (!c.teamName) return no(needTeam);
      if (c.role !== 'admin') return no('Chỉ quản trị sửa được giá sân. Nhờ quản trị team làm giúp nhé.');
      const prices = (a.prices ?? []).map((p) => ({ start: time(p.start), end: time(p.end), price: Math.round(Number(p.price)) }))
        .filter((p): p is { start: string; end: string; price: number } => !!p.start && !!p.end && p.end > p.start && p.price > 0 && p.price < 1e7)
        .sort((x, y) => x.start.localeCompare(y.start));
      if (!prices.length) return no(reply);
      const venue = findByName(c.venues, a.venue_name);
      return { reply, nav: {
        url: `/team/san/${venue?.id ?? 'moi'}`, label: 'Mở và kiểm tra',
        draft: { kind: 'venue', name: venue ? undefined : a.venue_name?.trim() || undefined, address: a.address?.trim() || undefined, prices },
        summary: [venue ? venue.name : `Địa điểm mới${a.venue_name ? `: ${a.venue_name}` : ''}`, ...prices.map((p) => `${p.start}–${p.end}: ${vnd(p.price)}/giờ`)],
      } };
    }
    default:
      return no(reply);
  }
}

// ---- Hand-off to the screen: the sheet stores the draft, the screen takes it once.
const KEY = 'cl.ai.draft';
let taken: { d: Draft; at: number } | null = null; // React dev mode runs initialisers twice: answer both
export function putDraft(d: Draft) { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch {} }
export function takeDraft<K extends Draft['kind']>(kind: K): Extract<Draft, { kind: K }> | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) { sessionStorage.removeItem(KEY); taken = { d: JSON.parse(raw) as Draft, at: Date.now() }; }
    const d = taken && Date.now() - taken.at < 2000 ? taken.d : null;
    return d?.kind === kind ? (d as Extract<Draft, { kind: K }>) : null;
  } catch { return null; }
}
