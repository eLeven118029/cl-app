export const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export const fromHHMM = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};

export const fmtDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });

export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return today ? `${t} hôm nay` : `${t} ${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`;
};

export const PARTS: Record<string, string> = { sang: 'Sáng', chieu: 'Chiều', toi: 'Tối' };

export const isFullName = (s: string) => s.trim().split(/\s+/).length >= 2;

/** "60" -> 60000. People type prices in thousands. */
export const parseK = (s: string) => {
  const n = Number(String(s).replace(/[^\d]/g, ''));
  return n > 0 && n < 10000 ? n * 1000 : n;
};
