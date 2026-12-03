'use client';

import { Suspense } from 'react';
import { NewSession } from '@/components/SessionForm';

export default function NewSessionPage() {
  return <Suspense><NewSession /></Suspense>;
}
