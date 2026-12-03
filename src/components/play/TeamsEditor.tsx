'use client';

import { useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { place } from '@/lib/play';

export type DraftTeam = { id?: string; members: string[] };

/** Arrange people into teams: drag a person onto a team / the pool / another person (swap), or tap
 *  one person then tap another person (swap) or a team / the pool (move). A full team takes no more. */
export default function TeamsEditor({ people, teams, size, onChange }: {
  people: { id: string; name: string }[]; teams: DraftTeam[]; size: number; onChange: (t: DraftTeam[]) => void;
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
    const bothInPool = !placed.has(sel) && !placed.has(id);
    if (bothInPool) return setSel(id);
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
      <Zone id="pool" onTap={() => tapTarget(null)} active={!!sel && placed.has(sel)}
        title={`Chưa vào đội (${pool.length})`} className="bg-white">
        {pool.length ? pool.map((id) => <Chip key={id} id={id} name={name(id)} selected={sel === id} onTap={() => tapPerson(id)} />)
          : <span className="text-[15px] text-black/60">Mọi người đã có đội</span>}
      </Zone>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {teams.map((t, i) => {
          const full = t.members.length >= size;
          return (
            <Zone key={i} id={`t:${i}`} onTap={() => tapTarget(i)} active={!!sel && !full && !t.members.includes(sel)}
              title={`Đội ${i + 1}`} className="bg-emerald-50 ring-1 ring-emerald-700/15" full={full}>
              {t.members.map((id) => <Chip key={id} id={id} name={name(id)} selected={sel === id} onTap={() => tapPerson(id)} />)}
              {Array.from({ length: Math.max(size - t.members.length, 0) }, (_, k) => (
                <span key={k} className="h-11 px-3 rounded-full border border-dashed border-emerald-800/30 text-[15px] text-black/60 grid place-items-center">Trống</span>
              ))}
            </Zone>
          );
        })}
      </div>
    </DndContext>
  );
}

function Zone({ id, title, children, onTap, active, full, className }: {
  id: string; title: string; children: React.ReactNode; onTap: () => void; active: boolean; full?: boolean; className: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: full });
  return (
    <div ref={setNodeRef} role="button" tabIndex={0} aria-label={`Chuyển vào ${title}`} onClick={onTap}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }}
      className={`rounded-2xl p-3 ${className} ${isOver || active ? 'outline-2 outline-dashed outline-primary' : ''}`}>
      <p className="text-[13px] font-semibold text-black/60 mb-2">{title}{full ? ' · đủ người' : ''}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ id, name, selected, onTap }: { id: string; name: string; selected: boolean; onTap: () => void }) {
  const drag = useDraggable({ id });
  const drop = useDroppable({ id: `p:${id}` });
  const style = drag.transform ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)`, zIndex: 30 } : undefined;
  return (
      <button ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n); }} type="button" style={style} {...drag.listeners} {...drag.attributes}
        aria-pressed={selected} onClick={(e) => { e.stopPropagation(); onTap(); }}
        className={`h-11 max-w-full px-4 rounded-full text-[15px] font-medium truncate touch-manipulation select-none transition-shadow
          ${selected ? 'bg-primary text-white shadow-lg' : drop.isOver ? 'bg-primary/20 text-black' : 'bg-[#f2f2f7] text-black'}
          ${drag.isDragging ? 'shadow-xl opacity-90' : ''}`}>
        {name}
      </button>
  );
}
