'use client';

import { useState } from 'react';
import { BlockTitle, List, ListItem, Sheet } from 'konsta/react';
import { IconCheck } from './Icons';

/** iOS-style choice row: label left, current value right, opens a list with a checkmark (replaces <select>). */
export default function PickerRow<T extends string>({ label, value, options, onChange, placeholder = 'Chọn' }: {
  label: string;
  value: T | '';
  options: { value: T; label: string }[];
  onChange: (v: T | '') => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label;
  return (
    <>
      <ListItem link title={label} onClick={() => setOpen(true)}
        after={<span className={current ? 'text-black/50' : 'text-black/30'}>{current ?? placeholder}</span>} />
      <Sheet opened={open} onBackdropClick={() => setOpen(false)} className="pb-safe w-full max-h-[75vh] overflow-auto">
        <BlockTitle>{label}</BlockTitle>
        <List strong inset dividers>
          {options.map((o) => (
            <ListItem key={o.value} link title={o.label}
              after={o.value === value ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
              onClick={() => { onChange(o.value); setOpen(false); }} />
          ))}
        </List>
      </Sheet>
    </>
  );
}
