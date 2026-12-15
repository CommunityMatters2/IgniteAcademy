"use client";

import { useRef } from "react";
import { AlertCircle, FileText, Loader2, Plus, X } from "lucide-react";
import { compressImage } from "@/components/ui/file-picker";
import { cn } from "@/lib/utils";

/** Screenshots stay sharp at 1800 px; anything bigger than ~700 KB gets shrunk to save storage. */
export const CHECKIN_COMPRESSION = { maxDim: 1800, targetBytes: 700 * 1024, quality: 0.8 };
const MAX_BYTES = 4 * 1024 * 1024;

export type PickedPhoto = {
  id: string;
  name: string;
  /** Local preview (object URL) for images; null for PDFs. */
  preview: string | null;
  status: "uploading" | "done" | "error";
  error?: string;
  key?: string;
  contentType?: string;
};

/**
 * A grid of thumbnails with an "Add" tile. The parent owns the list and does the uploading
 * (see `onFiles`), so several sections of one form can share one upload queue.
 */
export function MultiPhotoPicker({
  photos,
  max,
  onFiles,
  onRemove,
  addLabel = "Add photo",
}: {
  photos: PickedPhoto[];
  max: number;
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  addLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const room = max - photos.length;

  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {photos.map((p, i) => (
        <div
          key={p.id}
          className={cn(
            "relative aspect-[3/4] overflow-hidden rounded-2xl border bg-surface-2",
            p.status === "error" ? "border-danger" : "border-border",
          )}
        >
          {p.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.preview} alt={`Photo ${i + 1}`} className="size-full object-cover" />
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-muted">
              <FileText className="size-7 text-brand" />
              <span className="line-clamp-2 break-all">{p.name}</span>
            </span>
          )}
          <span className="absolute top-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">{i + 1}</span>
          {p.status === "uploading" && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              <Loader2 className="size-6 animate-spin" />
            </span>
          )}
          {p.status === "error" && (
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-danger px-2 py-1 text-[10px] leading-tight font-semibold text-white">
              <AlertCircle className="size-3 shrink-0" /> {p.error ?? "Upload failed"}
            </span>
          )}
          <button
            type="button"
            onClick={() => onRemove(p.id)}
            className="absolute top-1.5 right-1.5 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
            aria-label={`Remove photo ${i + 1}`}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      {room > 0 && (
        <label className="flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-surface-2 p-2 text-center transition-colors hover:border-brand hover:bg-brand-soft">
          <span className="flex size-10 items-center justify-center rounded-full bg-brand text-brand-fg">
            <Plus className="size-5" />
          </span>
          <span className="text-xs font-semibold">{addLabel}</span>
          <span className="text-[10px] text-muted">{room === 1 ? "1 more" : `up to ${room} more`}</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []).slice(0, room);
              if (inputRef.current) inputRef.current.value = "";
              if (files.length) onFiles(files);
            }}
          />
        </label>
      )}
    </div>
  );
}

/** Compress (images only) and check the size before uploading. */
export async function preparePhoto(file: File): Promise<{ file: File } | { error: string }> {
  const out = await compressImage(file, CHECKIN_COMPRESSION);
  if (out.size > MAX_BYTES) return { error: "Too big (max 4 MB)" };
  if (!/^(image\/|application\/pdf$)/.test(out.type)) return { error: "Photo or PDF only" };
  return { file: out };
}
