import type { Metadata } from 'next';
import { previewMeta } from '@/lib/preview';
import View from './View';

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string }> };

// Server wrapper: gives chat apps a title, description and preview image; the page itself is client-side.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, { v }] = await Promise.all([params, searchParams]);
  return previewMeta('moi', token, v);
}

export default function Page() {
  return <View />;
}
