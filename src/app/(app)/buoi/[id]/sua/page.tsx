'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { NewSession } from '@/components/SessionForm';

export default function EditSessionPage() {
  const { id } = useParams<{ id: string }>();
  return <Suspense><NewSession editId={id} /></Suspense>;
}
