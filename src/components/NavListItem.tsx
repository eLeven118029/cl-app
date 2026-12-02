'use client';

import { useRouter } from 'next/navigation';
import { ListItem } from 'konsta/react';

type Props = Omit<React.ComponentProps<typeof ListItem>, 'link' | 'onClick' | 'href' | 'component'> & { href: string };

/** List row that navigates inside the app (Konsta's ListItem would otherwise render a full-reload <a>). */
export default function NavListItem({ href, ...rest }: Props) {
  const router = useRouter();
  return <ListItem link onClick={() => router.push(href)} onMouseEnter={() => router.prefetch(href)} {...rest} />;
}
