'use client';

import { useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Badge, Chip, Glass, Link } from 'konsta/react';
import { IconClose } from '@/components/Icons';
import { place } from '@/lib/play';

export type DraftTeam = { id?: string; no?: number; members: string[] };

/** Arrange people into teams: drag a person onto a team / the tray / another person (swap), or tap
 *  one person then tap another person (swap) or a team / the tray (move). A full team takes no more.
 *  Teams are one row each; people not in a team sit in a tray stuck to the bottom, by the thumb. */
export default function TeamsEditor({ people, teams, size, onChange, footer }: {
  people: { id: string; name: string }[]; teams: DraftTeam[]; size: number; onChange: (t: DraftTeam[]) => void; footer?: React.ReactNode;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? '?';
  const placed = new Set(teams.flatMap((t) => t.members));
  const pool = people.filter((p) => !placed.has(p.id)).map((p) => p.id);

  const apply = (person: string, to: number | null, swapWith?: string) => {
    const lists = place(teams.map((t) => t.members), person, to, size, swapWith);
    onChange(teams.map((t, i) => ({ ...t, members: lists[i] })));
    setSel(null);
  };
  const tapPerson = (id: string) => {
    if (!sel || sel === id) return setSel(sel === id ? null : id);
    if (!placed.has(sel) && !placed.has(id)) return setSel(id);
    apply(sel, null, id);
  };
  const tapTarget = (to: number | null) => { if (sel) apply(sel, to); };
  const onDragEnd = (e: DragEndEvent) => {
    const person = String(e.active.id);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over || over === person) return;
    if (over.startsWith('p:')) {
      const other = over.slice(2);
      if (!placed.has(person) && !placed.has(other)) return;
      return apply(person, null, other);
    }
    apply(person, over === 'pool' ? null : Number(over.slice(2)));
  };

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="space-y-2">
        {teams.map((t, i) => {
          const full = t.members.length >= size;
          const label = `Đội ${t.no ?? i + 1}`;
          return (
            <Zone key={i} id={`t:${i}`} onTap={() => tapTarget(i)} active={!!sel && !full && !t.members.includes(sel)} label={label} full={full}
              className={`border-2 border-transparent ${full ? 'bg-primary/5 dark:bg-primary/15' : 'bg-white dark:bg-ios-dark-surface-1'}`}>
              <div className="w-14 shrink-0">
                <p className="text-[15px] font-semibold leading-tight">{label}</p>
                <Badge colors={{ bg: 'bg-black/[0.06]', text: 'text-black/60 dark:text-white/60' }} className="tabular">{t.members.length}/{size}</Badge>
              </div>
              <div className={`flex-1 min-w-0 grid gap-2 ${size === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {t.members.map((id) => <Person key={id} id={id} name={name(id)} selected={sel === id} onTap={() => tapPerson(id)} />)}
                {Array.from({ length: Math.max(size - t.members.length, 0) }, (_, k) => (
                  <span key={k} className="h-12 rounded-xl border border-dashed border-black/15 dark:border-white/20 text-[15px] text-black/60 dark:text-white/60 grid place-items-center">Trống</span>
                ))}
              </div>
              {!t.members.length && (
                <Link iconOnly component="button" type="button" aria-label={`Bỏ ${label}`} colors={{ textIos: 'text-black/60 dark:text-white/60', textMaterial: 'text-black/60 dark:text-white/60' }}
                  onClick={(e: React.MouseEvent) => { e.stopPropagation(); onChange(teams.filter((_, j) => j !== i)); }}
                  className="w-11 h-11 -mr-1 shrink-0"><IconClose className="w-5 h-5" /></Link>
              )}
            </Zone>
          );
        })}
      </div>
      {/* Tray: stays at the bottom while scrolling, with whatever the screen puts under it (its main button). */}
      <Glass highlight={false} className="sticky bottom-[calc(env(safe-area-inset-bottom)+12px)] z-10 mt-3 rounded-[28px] p-3">
        <Zone id="pool" onTap={() => tapTarget(null)} active={!!sel && placed.has(sel)} label="Chưa vào đội" className="bg-white dark:bg-ios-dark-surface-1 flex-col !items-stretch">
          <p className="text-[13px] font-semibold text-black/60 dark:text-white/60">Chưa vào đội <span className="font-normal tabular">{pool.length}</span></p>
          <div className="flex flex-wrap gap-2">
            {pool.length ? pool.map((id) => <Person key={id} id={id} name={name(id)} selected={sel === id} onTap={() => tapPerson(id)} pill />)
              : <span className="text-[15px] text-black/60 dark:text-white/60">Mọi người đã có đội</span>}
          </div>
        </Zone>
        {footer}
      </Glass>
    </DndContext>
  );
}

function Zone({ id, label, children, onTap, active, full, className }: {
  id: string; label: string; children: React.ReactNode; onTap: () => void; active: boolean; full?: boolean; className: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: full });
  return (
    <div ref={setNodeRef} role="button" tabIndex={0} aria-label={`Chuyển vào ${label}`} onClick={onTap}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }}
      className={`rounded-2xl p-2.5 flex items-center gap-3 ${className} ${isOver || active ? 'outline-2 outline-dashed outline-primary' : ''}`}>
      {children}
    </div>
  );
}

function Person({ id, name, selected, onTap, pill }: { id: string; name: string; selected: boolean; onTap: () => void; pill?: boolean }) {
  const drag = useDraggable({ id });
  const drop = useDroppable({ id: `p:${id}` });
  const style = drag.transform ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)`, zIndex: 30, position: 'relative' as const } : undefined;
  return (
    <Chip component="button" {...{ type: 'button' }} ref={(n: HTMLElement | null) => { drag.setNodeRef(n); drop.setNodeRef(n); }} style={style} {...drag.listeners} {...drag.attributes}
      aria-pressed={selected} onClick={(e: React.MouseEvent) => { e.stopPropagation(); onTap(); }}
      colors={{
        fillBgIos: selected ? 'bg-primary shadow-lg' : drop.isOver ? 'bg-primary/20' : 'bg-[#f2f2f7]',
        fillTextIos: selected ? 'text-white' : 'text-black dark:text-white/92',
        fillBgMaterial: selected ? 'bg-primary shadow-lg' : drop.isOver ? 'bg-primary/20' : 'bg-[#f2f2f7]',
        fillTextMaterial: selected ? 'text-white' : 'text-black dark:text-white/92',
      }}
      className={`!h-12 min-w-0 max-w-full ${pill ? '!px-4' : '!rounded-xl'} !text-[15px] font-medium touch-manipulation select-none transition-shadow ${drag.isDragging ? 'shadow-xl opacity-90' : ''}`}>
      <span className="min-w-0 truncate">{name}</span>
    </Chip>
  );
}
