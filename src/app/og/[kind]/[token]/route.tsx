import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { loadPreview, STATUS_LABEL, type Kind, type Preview } from '@/lib/preview';
import { fmt } from '@/lib/money';

// Link preview image, 1200×630 (what Zalo and Messenger expect). Drawn from live data on request.
const GREEN = '#0d7a56';
const MUTED = 'rgba(0,0,0,0.55)';
const CHIP: Record<string, [string, string]> = {
  open: ['rgba(22,163,74,0.12)', '#166534'], locked: ['rgba(13,122,86,0.12)', GREEN],
  closed: ['rgba(0,0,0,0.06)', MUTED], cancelled: ['rgba(220,38,38,0.10)', '#b91c1c'],
};

const fonts = Promise.all(['Regular', 'Bold'].map((w) => readFile(join(process.cwd(), `assets/fonts/BeVietnamPro-${w}.ttf`))));
const one = { whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis' };

function Chip({ text, bg, color }: { text: string; bg: string; color: string }) {
  return <div style={{ display: 'flex', flexShrink: 0, padding: '6px 20px', borderRadius: 999, background: bg, color, fontSize: 26, fontWeight: 700 }}>{text}</div>;
}

function Tile({ name, src, size }: { name: string; src: string | null; size: number }) {
  if (src) return <img src={src} width={size} height={size} style={{ borderRadius: size, objectFit: 'cover' }} alt="" />;
  return <div style={{ display: 'flex', width: size, height: size, borderRadius: size, background: GREEN, color: 'white', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.48, fontWeight: 700 }}>
    {name.trim().charAt(0).toUpperCase() || 'C'}
  </div>;
}

/** Name capsules, wrapping; at most `max`, then "+N". */
function Names({ names, max }: { names: string[]; max: number }) {
  const shown = names.slice(0, max);
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
    {shown.map((n, i) => <div key={i} style={{ display: 'flex', maxWidth: 300, padding: '8px 20px', borderRadius: 999, background: 'rgba(13,122,86,0.08)', fontSize: 28, ...one }}>{n}</div>)}
    {names.length > max && <div style={{ display: 'flex', padding: '8px 20px', fontSize: 28, color: MUTED }}>+{names.length - max}</div>}
  </div>;
}

function Body({ p }: { p: Preview }) {
  if (p.kind === 'b') {
    const [bg, color] = CHIP[p.status];
    return <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, marginTop: 18, ...one }}>{p.title}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
        <div style={{ display: 'flex', fontSize: 32, color: MUTED, ...one }}>{[p.when, p.venue].filter(Boolean).join(' · ')}</div>
        <Chip text={STATUS_LABEL[p.status]} bg={bg} color={color} />
      </div>
      <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, marginTop: 28 }}>
        {p.names.length ? `${p.names.length} người đã đăng ký` : 'Chưa ai đăng ký'}
        {p.est ? <span style={{ fontWeight: 400, color: MUTED, marginLeft: 16 }}>· Tạm tính sân ~{fmt(p.est)}/người</span> : null}
      </div>
      <Names names={p.names} max={10} />
    </div>;
  }
  if (p.kind === 'v') {
    const max = Math.max(0, ...p.options.map((o) => o.count));
    const shown = p.options.slice(0, 4);
    return <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', fontSize: 60, fontWeight: 700, marginTop: 18, ...one }}>{p.title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 28 }}>
        {shown.map((o, i) => {
          const top = max > 0 && o.count === max;
          return <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ display: 'flex', width: 330, fontSize: 30, fontWeight: top ? 700 : 400, ...one }}>{o.label}</div>
            <div style={{ display: 'flex', flex: 1, height: 22, borderRadius: 11, background: 'rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', width: `${max && o.count ? Math.max(3, (o.count / max) * 100) : 0}%`, height: 22, borderRadius: 11, background: top ? GREEN : 'rgba(13,122,86,0.45)' }} />
            </div>
            <div style={{ display: 'flex', width: 60, justifyContent: 'flex-end', fontSize: 32, fontWeight: 700 }}>{o.count}</div>
          </div>;
        })}
        {p.options.length > shown.length && <div style={{ display: 'flex', fontSize: 28, color: MUTED }}>+{p.options.length - shown.length} ngày khác</div>}
      </div>
    </div>;
  }
  return <div style={{ display: 'flex', alignItems: 'center', gap: 40, marginTop: 8 }}>
    <Tile name={p.team.name} src={p.team.avatar} size={180} />
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', fontSize: 32, color: MUTED }}>Lời mời vào team</div>
      <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, ...one }}>{p.team.name}</div>
      {p.count != null && <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, marginTop: 12 }}>{p.count} thành viên</div>}
      <Names names={p.names} max={8} />
    </div>
  </div>;
}

const FOOT: Record<Kind, string> = { b: 'Bấm để xem và đăng ký', v: 'Bấm để chọn ngày bạn đi được', moi: 'Bấm để vào team' };

export async function GET(_: Request, { params }: { params: Promise<{ kind: string; token: string }> }) {
  const { kind, token } = await params;
  const p = ['b', 'v', 'moi'].includes(kind) ? await loadPreview(kind as Kind, token) : null;
  const [regular, bold] = await fonts;
  const header = p && p.kind !== 'moi' && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <Tile name={p.team.name} src={p.team.avatar} size={52} />
      <div style={{ display: 'flex', flex: 1, fontSize: 28, color: MUTED, ...one }}>{p.team.name}{p.kind === 'v' ? ' · Vote lịch' : ''}</div>
      {p.kind === 'v' && p.closed && <Chip text="Đã đóng" bg="rgba(0,0,0,0.06)" color={MUTED} />}
    </div>
  );
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', padding: 36, background: '#efeff4', fontFamily: 'BVP', color: '#000' }}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '44px 52px', borderRadius: 40, background: 'white', overflow: 'hidden' }}>
        {p ? <div style={{ display: 'flex', flexDirection: 'column' }}>{header}<Body p={p} /></div> : <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}><Tile name="CL" src={null} size={96} /><div style={{ display: 'flex', fontSize: 80, fontWeight: 700 }}>CL</div></div>
          <div style={{ display: 'flex', fontSize: 40, color: MUTED, marginTop: 32 }}>Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.</div>
        </div>}
        <div style={{ display: 'flex', marginTop: 'auto', fontSize: 26, color: GREEN, fontWeight: 700 }}>CL · {p ? FOOT[p.kind] : 'Mở app'}</div>
      </div>
    </div>,
    {
      width: 1200, height: 630,
      fonts: [{ name: 'BVP', data: regular, weight: 400 }, { name: 'BVP', data: bold, weight: 700 }],
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' },
    },
  );
}
