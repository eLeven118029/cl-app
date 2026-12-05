export const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export const fromHHMM = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};

const WEEKDAY = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const dm = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

/** "Thứ 4, 02/12" */
export const fmtDate = (d: string) => {
  const x = new Date(d + 'T00:00:00');
  return `${WEEKDAY[x.getDay()]}, ${dm(x)}`;
};

/** "02/12" */
export const fmtDay = (d: string) => dm(new Date(d + 'T00:00:00'));

/** "16:47 hôm nay" or "16:47 24/11" */
export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  const t = toHHMM(d.getHours() * 60 + d.getMinutes());
  return new Date().toDateString() === d.toDateString() ? `${t} hôm nay` : `${t} ${dm(d)}`;
};

/** Play time of a session: its own time, else the span of its courts. "19:00–21:00" or "". */
export function sessionTime(s: { start_min?: number | null; end_min?: number | null }, courts: { start_min: number; end_min: number }[] = []) {
  const start = s.start_min ?? (courts.length ? Math.min(...courts.map((c) => c.start_min)) : null);
  const end = s.end_min ?? (courts.length ? Math.max(...courts.map((c) => c.end_min)) : null);
  if (start == null) return '';
  return end != null ? `${toHHMM(start)}–${toHHMM(end)}` : toHHMM(start);
}

/** "Thứ 4, 02/12 · 19:00–21:00" */
export const fmtWhen = (d: string, time: string) => (time ? `${fmtDate(d)} · ${time}` : fmtDate(d));

/** "Tối thứ 4": what teams actually call a session. */
export const autoTitle = (d: string, startMin = 19 * 60) => {
  const day = new Date(d + 'T00:00:00').getDay();
  const part = startMin < 12 * 60 ? 'Sáng' : startMin < 17 * 60 ? 'Chiều' : 'Tối';
  return `${part} ${day === 0 ? 'Chủ nhật' : `thứ ${day + 1}`}`;
};

/** 05:00 … 24:00 every 30 minutes. Pickers use these instead of <input type="time">, which shows
 *  12-hour "07:00 CH" (cut off in narrow fields) on phones set to 12-hour time. */
export const TIME_OPTIONS = Array.from({ length: 39 }, (_, i) => toHHMM(300 + i * 30));

/** "Đến 18:00 Thứ 4, 02/12" for a lock deadline. */
export const fmtDeadline = (iso: string) => {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${toHHMM(d.getHours() * 60 + d.getMinutes())} ${fmtDate(day)}`;
};

export const PARTS: Record<string, string> = { sang: 'Sáng', chieu: 'Chiều', toi: 'Tối' };

/** A poll option's time: "Tối", "19:00–21:00", or '' for the whole day. */
export const optTime = (o: { part: string | null; start_min?: number | null; end_min?: number | null }) =>
  o.part ? PARTS[o.part] ?? o.part : o.start_min != null && o.end_min != null ? `${toHHMM(o.start_min)}–${toHHMM(o.end_min)}` : '';

export const isFullName = (s: string) => s.trim().split(/\s+/).length >= 2;

/** "60" -> 60000. People type prices in thousands. */
export const parseK = (s: string) => {
  const n = Number(String(s).replace(/[^\d]/g, ''));
  return n > 0 && n < 10000 ? n * 1000 : n;
};

/** 80000 -> "80": show a stored price in the thousands people type. */
export const toK = (n: number) => (n % 1000 === 0 ? String(n / 1000) : String(n));

/** The rule people need before signing up, with the deadline when the host set one. */
export const cancelRule = (lockAt: string | null) =>
  `Hủy được ${lockAt ? `đến ${fmtDeadline(lockAt)}` : 'đến khi host chốt danh sách'}. Sau đó ai có tên vẫn chia tiền dù vắng.`;

export type PastRange = 'week' | 'month' | 'day' | 'all';
/** Is play day d (YYYY-MM-DD) in the range around today? Weeks start on Monday; "day" matches the picked day. */
export const inRange = (d: string, range: PastRange, today: string, day = today) => {
  if (range === 'all') return true;
  if (range === 'day') return d === day;
  if (range === 'month') return d.slice(0, 7) === today.slice(0, 7);
  const t = new Date(today + 'T00:00:00Z');
  const monday = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  return d >= monday && d <= today;
};
