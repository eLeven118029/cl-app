'use client';

import { useState } from 'react';
import { List, ListItem } from 'konsta/react';
import { IconCheck, IconPlus } from './Icons';
import { ActionRow, AppSheet } from './Sections';

/** iOS-style choice row: label left, current value right, opens a list with a checkmark (replaces <select>). */
export default function PickerRow<T extends string>({ label, value, options, onChange, placeholder = 'Chọn', add }: {
  label: string;
  value: T | '';
  options: { value: T; label: string }[];
  onChange: (v: T | '') => void;
  placeholder?: string;
  /** A last row that makes a new option (e.g. "Thêm sân mới"); the list closes first. */
  add?: { label: string; onClick: () => void };
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label;
  return (
    <>
      <ListItem link title={label} onClick={() => setOpen(true)}
        after={<span className={`truncate max-w-[55vw] ${current ? 'text-black/60 dark:text-white/60' : 'text-black/30 dark:text-white/30'}`}>{current ?? placeholder}</span>} />
      <AppSheet opened={open} onClose={() => setOpen(false)} title={label}>
        <List strong inset dividers>
          {options.map((o) => (
            <ListItem key={o.value} link chevron={false} title={o.label}
              after={o.value === value ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
              onClick={() => { onChange(o.value); setOpen(false); }} />
          ))}
          {add && <ActionRow onClick={() => { setOpen(false); add.onClick(); }}><span className="inline-flex items-center gap-1"><IconPlus className="w-5 h-5" />{add.label}</span></ActionRow>}
        </List>
      </AppSheet>
    </>
  );
}
