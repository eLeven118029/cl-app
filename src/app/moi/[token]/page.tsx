import type { Metadata } from 'next';
import { previewMeta } from '@/lib/preview';
import View from './View';

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string; next?: string }> };

// Server wrapper: gives chat apps a title, description and preview image; the page itself is client-side.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, { v }] = await Promise.all([params, searchParams]);
  return previewMeta('moi', token, v);
}

export default async function Page({ searchParams }: Props) {
  // Read on the server: on a client-side jump from "Vào team", location.search is still the old page's.
  const { next } = await searchParams;
  return <View next={next} />;
}
