import { loadPreview, type Kind } from '@/lib/preview';
import { renderCard } from '@/lib/og-card';

// Link preview image, drawn from live data on request. Layout lives in lib/og-card.tsx.
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; token: string }> }) {
  const { kind, token } = await params;
  return renderCard(['b', 'v', 'moi'].includes(kind) ? await loadPreview(kind as Kind, token) : null);
}
