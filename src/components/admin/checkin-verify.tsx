"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Staff must confirm what the proof actually shows before approving a check-in.
 * "Matches" copies the student's numbers; "Different" asks for the real numbers.
 */
export function CheckinVerifyFields({ claimedPresent, claimedLate }: { claimedPresent: number; claimedLate: number }) {
  const [mode, setMode] = useState<"" | "match" | "different" | "no_proof">("");
  const opt = (value: typeof mode, label: string) => (
    <label
      className={cn(
        "flex min-h-10 cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 text-center text-xs font-semibold",
        mode === value ? "border-brand bg-brand-soft text-fg" : "border-border bg-surface-2 text-muted",
      )}
    >
      <input type="radio" name="verify" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
      {label}
    </label>
  );
  return (
    <div className="space-y-2 rounded-2xl border border-border p-3">
      <p className="text-sm font-semibold">Does the proof match what they reported?</p>
      <div className="grid grid-cols-3 gap-1.5">
        {opt("match", "Yes, matches")}
        {opt("different", "No, different")}
        {opt("no_proof", "Can't tell")}
      </div>
      {mode === "different" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted">
            Days at school per proof
            <input
              name="verifiedPresent"
              type="number"
              min={0}
              max={5}
              required
              defaultValue={claimedPresent}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            />
          </label>
          <label className="text-xs text-muted">
            Days late per proof
            <input
              name="verifiedLate"
              type="number"
              min={0}
              max={5}
              required
              defaultValue={claimedLate}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            />
          </label>
        </div>
      )}
      {mode === "no_proof" && (
        <p className="text-xs text-muted">Use “Needs redo” and ask for a clearer screenshot from the school portal.</p>
      )}
    </div>
  );
}
