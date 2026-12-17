"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";

export type PickStudent = { id: string; name: string; cohortId: string | null; school: string | null };

/** Searchable checkbox list of students; selected ids post as hidden inputs named `name`. */
export function StudentPicker({
  students,
  cohorts,
  selected,
  onChange,
  name = "recipientIds",
}: {
  students: PickStudent[];
  cohorts: { id: string; name: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  name?: string;
}) {
  const [q, setQ] = useState("");
  const set = new Set(selected);
  const shown = students.filter((s) => `${s.name} ${s.school ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => onChange(set.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-surface-2 p-3">
      {selected.map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          {selected.length} student{selected.length === 1 ? "" : "s"} selected
        </p>
        <div className="flex gap-1">
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...new Set([...selected, ...shown.map((s) => s.id)])])}>
            Select {q ? "shown" : "all"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange([])} disabled={!selected.length}>
            Clear
          </Button>
        </div>
      </div>
      {cohorts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {cohorts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange([...new Set([...selected, ...students.filter((s) => s.cohortId === c.id).map((s) => s.id)])])}
              className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted hover:text-fg"
            >
              + {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students…" className="h-10 bg-surface pl-9 text-sm" />
      </div>
      <ul className="max-h-64 space-y-0.5 overflow-y-auto">
        {shown.map((s) => (
          <li key={s.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface">
              <input type="checkbox" checked={set.has(s.id)} onChange={() => toggle(s.id)} className="size-4 accent-[var(--brand)]" />
              <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
              {s.school && <span className="hidden truncate text-xs text-muted sm:block">{s.school}</span>}
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-2 py-2 text-sm text-muted">No students match.</li>}
      </ul>
    </div>
  );
}
