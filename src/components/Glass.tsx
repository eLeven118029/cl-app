'use client';

import NextLink from 'next/link';
import { Link, NavbarBackLink } from 'konsta/react';

// Navbar buttons, all Konsta: the Navbar wraps its left/right content in Konsta's Liquid Glass.

type BtnProps = {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  /** Accessible name; given = icon-only (round) button. */
  label?: string;
  /** The screen's confirm action (Lưu, Tạo): Konsta's filled button. */
  prominent?: boolean;
  disabled?: boolean;
};

export function GlassButton({ children, onClick, href, label, prominent, disabled }: BtnProps) {
  // The navbar's own glass capsule takes the accent tint (globals.css .nav-prominent).
  if (prominent) return <Link component="button" type="button" onClick={onClick} {...{ disabled }}
    colors={{
      textIos: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      navbarTextIos: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      textMaterial: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      navbarTextMaterial: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
    }} className="nav-prominent px-4 font-semibold">{children}</Link>;
  const extra = { 'aria-label': label, title: label, onClick, ...(disabled ? { 'aria-disabled': true, className: 'opacity-40 pointer-events-none' } : {}) };
  return href
    ? <Link iconOnly={!!label} component={NextLink} href={href} {...extra}>{children}</Link>
    : <Link iconOnly={!!label} component="button" type="button" {...extra}>{children}</Link>;
}

/** Konsta's back link: chevron in glass on iOS, the Material arrow on Android. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return <NavbarBackLink onClick={onClick} showText={false} aria-label="Quay lại" />;
}
