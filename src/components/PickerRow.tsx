'use client';

import { useState } from 'react';
import { List, ListItem } from 'konsta/react';
import { IconCheck } from './Icons';
import { AppSheet } from './Sections';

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
        after={<span className={`truncate max-w-[55vw] ${current ? 'text-black/60' : 'text-black/30'}`}>{current ?? placeholder}</span>} />
      <AppSheet opened={open} onClose={() => setOpen(false)} title={label}>
        <List strong inset dividers>
          {options.map((o) => (
            <ListItem key={o.value} link chevron={false} title={o.label}
              after={o.value === value ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
              onClick={() => { onChange(o.value); setOpen(false); }} />
          ))}
        </List>
      </AppSheet>
    </>
  );
}
