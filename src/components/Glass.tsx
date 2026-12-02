'use client';

import Link from 'next/link';
import { NavbarBackLink } from 'konsta/react';
import { usePlatform } from './KonstaRoot';

// iOS 27 "Liquid Glass" look, approximated with CSS (see .glass in globals.css).

type BtnProps = {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  label?: string; // accessible name when children is only an icon
  className?: string;
};

/** Round (icon) or capsule (text) glass button for the navbar. Plain text link on Android. */
export function GlassButton({ children, onClick, href, label, className = '' }: BtnProps) {
  const ios = usePlatform() === 'ios';
  const cls = ios
    ? `glass inline-flex items-center justify-center h-11 min-w-11 px-3.5 rounded-full text-[17px] font-medium text-black ${className}`
    : `inline-flex items-center justify-center h-11 min-w-11 px-3 text-primary font-medium ${className}`;
  return href
    ? <Link href={href} aria-label={label} className={cls}>{children}</Link>
    : <button type="button" onClick={onClick} aria-label={label} className={cls}>{children}</button>;
}

/** Back button: glass circle with a chevron on iOS, the standard Material back arrow on Android. */
export function BackButton({ onClick }: { onClick: () => void }) {
  const ios = usePlatform() === 'ios';
  if (!ios) return <NavbarBackLink onClick={onClick} />;
  return (
    <GlassButton onClick={onClick} label="Quay lại" className="ml-2 !px-0 w-11">
      <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
    </GlassButton>
  );
}
