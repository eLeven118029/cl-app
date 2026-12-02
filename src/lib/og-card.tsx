import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { fmt } from './money';
import type { Preview } from './preview';

// Link preview image, 1200×630. Chat apps show it ~300px wide (¼ size), so every text is ≥ 40px
// here and there are at most 4 rows. Each link type has its own background so people can tell
// them apart before reading: open session = solid green (the one that matters most).
const GREEN = '#0d7a56';
const INK = '#111';
const GREY = '#6b6b70';
const RED = '#c62828';

const fonts = Promise.all(['Regular', 'Bold'].map((w) => readFile(join(process.cwd(), `assets/fonts/BeVietnamPro-${w}.ttf`))));
const one = { whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis' };

function Label({ text, color }: { text: string; color: string }) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
    <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, letterSpacing: 2, color, ...one }}>{text}</div>
    <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, color, opacity: 0.7 }}>CL</div>
  </div>;
}

function Pill({ text, bg, color }: { text: string; bg: string; color: string }) {
  return <div style={{ display: 'flex', flexShrink: 0, alignItems: 'center', height: 100, padding: '0 48px', borderRadius: 50, background: bg, color, fontSize: 48, fontWeight: 700 }}>{text}</div>;
}

const Link = ({ text }: { text: string }) => <div style={{ display: 'flex', flexShrink: 0, fontSize: 46, fontWeight: 700, color: GREEN }}>{text}</div>;

function Photo({ name, src, size }: { name: string; src: string | null; size: number }) {
  if (src) return <img src={src} width={size} height={size} style={{ borderRadius: size, objectFit: 'cover', flexShrink: 0 }} alt="" />;
  return <div style={{ display: 'flex', flexShrink: 0, width: size, height: size, borderRadius: size, background: GREEN, color: 'white', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.46, fontWeight: 700 }}>
    {name.trim().charAt(0).toUpperCase() || 'C'}
  </div>;
}

const Page = ({ bg, color, children }: { bg: string; color: string; children: React.ReactNode }) =>
  <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', padding: '56px 64px', background: bg, color, fontFamily: 'BVP' }}>{children}</div>;

const Bottom = ({ children }: { children: React.ReactNode }) =>
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, marginTop: 'auto' }}>{children}</div>;

const STATE: Record<string, [string, string]> = { locked: ['ĐÃ CHỐT DANH SÁCH', GREEN], closed: ['ĐÃ TÍNH TIỀN', GREY], cancelled: ['ĐÃ HỦY', RED] };

function Session({ p }: { p: Extract<Preview, { kind: 'b' }> }) {
  const open = p.status === 'open';
  const hero = p.custom ? p.title : p.date.replace(', ', ' · ');
  const line = [p.custom ? p.date : '', p.time, p.venue].filter(Boolean).join(' · ');
  const who = p.names.length ? `${p.names.length} người` : 'Chưa ai đăng ký';
  if (open) {
    return <Page bg={GREEN} color="white">
      <Label text="ĐĂNG KÝ BUỔI ĐÁNH" color="#bfe5d3" />
      <div style={{ display: 'flex', fontSize: 128, fontWeight: 700, lineHeight: 1.1, marginTop: 20, ...one }}>{hero}</div>
      {line && <div style={{ display: 'flex', fontSize: 54, marginTop: 8, opacity: 0.92, ...one }}>{line}</div>}
      <Bottom>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ display: 'flex', fontSize: 48, fontWeight: 700, ...one }}>{p.names.length ? `${who} đã đăng ký` : who}</div>
          {p.est ? <div style={{ display: 'flex', fontSize: 40, opacity: 0.85, ...one }}>Tạm tính ~{fmt(p.est)}/người</div> : null}
        </div>
        <Pill text="Đăng ký ngay →" bg="white" color={GREEN} />
      </Bottom>
    </Page>;
  }
  const [label, color] = STATE[p.status];
  const gone = p.status === 'cancelled';
  return <Page bg="#f2f2f5" color={INK}>
    <Label text={label} color={color} />
    <div style={{ display: 'flex', fontSize: 128, fontWeight: 700, lineHeight: 1.1, marginTop: 20, color: gone ? GREY : INK, textDecoration: gone ? 'line-through' : 'none', ...one }}>{hero}</div>
    {line && <div style={{ display: 'flex', fontSize: 54, marginTop: 8, color: GREY, ...one }}>{line}</div>}
    <Bottom>
      <div style={{ display: 'flex', fontSize: 52, fontWeight: 700, ...one }}>{gone ? '' : `${p.names.length} người tham gia`}</div>
      <Link text="Xem chi tiết →" />
    </Bottom>
  </Page>;
}

function Vote({ p }: { p: Extract<Preview, { kind: 'v' }> }) {
  const max = Math.max(0, ...p.options.map((o) => o.count));
  const shown = p.options.slice(0, 3);
  const more = p.options.length - shown.length;
  return <Page bg={p.closed ? '#f2f2f5' : '#e6f2ec'} color={INK}>
    <Label text={`${p.closed ? 'VOTE ĐÃ ĐÓNG' : 'VOTE LỊCH'} · ${p.voters} NGƯỜI ĐÃ VOTE`} color={p.closed ? GREY : GREEN} />
    <div style={{ display: 'flex', fontSize: 76, fontWeight: 700, lineHeight: 1.15, marginTop: 16, ...one }}>{p.title}</div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 20 }}>
      {shown.map((o, i) => {
        const top = max > 0 && o.count === max;
        return <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', width: 440, fontSize: 46, fontWeight: top ? 700 : 400, ...one }}>{o.label}</div>
          <div style={{ display: 'flex', flex: 1, height: 36, borderRadius: 18, background: 'rgba(0,0,0,0.07)' }}>
            {o.count > 0 && <div style={{ display: 'flex', width: `${Math.max(6, (o.count / max) * 100)}%`, height: 36, borderRadius: 18, background: top ? GREEN : 'rgba(13,122,86,0.45)' }} />}
          </div>
          <div style={{ display: 'flex', width: 56, justifyContent: 'flex-end', fontSize: 50, fontWeight: 700 }}>{o.count}</div>
        </div>;
      })}
    </div>
    <Bottom>
      <div style={{ display: 'flex', fontSize: 40, color: GREY }}>{more > 0 ? `+${more} lựa chọn khác` : ''}</div>
      {p.closed ? <Link text="Xem kết quả →" /> : <Pill text="Chọn ngày →" bg={GREEN} color="white" />}
    </Bottom>
  </Page>;
}

function Invite({ p }: { p: Extract<Preview, { kind: 'moi' }> }) {
  return <Page bg="white" color={INK}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 56, flex: 1 }}>
      <Photo name={p.team.name} src={p.team.avatar} size={300} />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, letterSpacing: 2, color: GREEN }}>LỜI MỜI VÀO TEAM</div>
        <div style={{ display: 'flex', fontSize: 92, fontWeight: 700, lineHeight: 1.1, marginTop: 12, maxHeight: 204, overflow: 'hidden' }}>{p.team.name}</div>
        {p.count != null && <div style={{ display: 'flex', fontSize: 52, color: GREY, marginTop: 12 }}>{p.count} thành viên</div>}
        <div style={{ display: 'flex', marginTop: 32 }}><Pill text="Vào team →" bg={GREEN} color="white" /></div>
      </div>
    </div>
  </Page>;
}

function Fallback() {
  return <Page bg={GREEN} color="white">
    <div style={{ display: 'flex', fontSize: 140, fontWeight: 700 }}>CL</div>
    <div style={{ display: 'flex', fontSize: 56, marginTop: 24, maxWidth: 900 }}>Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.</div>
  </Page>;
}

export async function renderCard(p: Preview | null) {
  const [regular, bold] = await fonts;
  const el = !p ? <Fallback /> : p.kind === 'b' ? <Session p={p} /> : p.kind === 'v' ? <Vote p={p} /> : <Invite p={p} />;
  return new ImageResponse(el, {
    width: 1200, height: 630,
    fonts: [{ name: 'BVP', data: regular, weight: 400 }, { name: 'BVP', data: bold, weight: 700 }],
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' },
  });
}
