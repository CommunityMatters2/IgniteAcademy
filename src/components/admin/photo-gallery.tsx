"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X } from "lucide-react";

export type GalleryPhoto = { url: string; contentType: string | null; label: string };

const viewable = (t: string | null) => Boolean(t?.startsWith("image/") && !/hei[cf]/.test(t));

/** Thumbnail strip; tap one to page through every photo full-screen (← → keys work too). */
export function PhotoGallery({ photos }: { photos: GalleryPhoto[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const cur = open == null ? null : photos[open];

  useEffect(() => {
    if (open == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => (i == null ? i : (i + 1) % photos.length));
      if (e.key === "ArrowLeft") setOpen((i) => (i == null ? i : (i - 1 + photos.length) % photos.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, photos.length]);

  if (!photos.length) return <p className="rounded-2xl bg-surface-2 px-3 py-2 text-xs text-muted">No photos</p>;

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {photos.map((p, i) =>
          viewable(p.contentType) ? (
            <button
              key={p.url}
              type="button"
              onClick={() => setOpen(i)}
              className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-surface-2"
              aria-label={`Open ${p.label}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.label} loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1.5 py-0.5 text-left text-[10px] font-semibold text-white">{p.label}</span>
            </button>
          ) : (
            <a
              key={p.url}
              href={p.url}
              target="_blank"
              rel="noreferrer"
              className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl bg-surface-2 text-xs font-semibold text-brand hover:bg-surface-3"
            >
              <FileText className="size-6" />
              {p.label}
            </a>
          ),
        )}
      </div>

      {cur && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-black/90 p-3" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <div className="flex items-center gap-2 text-white" onClick={(e) => e.stopPropagation()}>
            <span className="flex-1 text-sm font-semibold">
              {cur.label} · {open! + 1} / {photos.length}
            </span>
            <a href={cur.url} target="_blank" rel="noreferrer" className="rounded-full p-2 hover:bg-white/10" aria-label="Open original">
              <ExternalLink className="size-5" />
            </a>
            <button type="button" onClick={() => setOpen(null)} className="rounded-full p-2 hover:bg-white/10" aria-label="Close">
              <X className="size-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            {viewable(cur.contentType) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cur.url} alt={cur.label} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
            ) : (
              <a href={cur.url} target="_blank" rel="noreferrer" className="rounded-2xl bg-white/10 px-6 py-4 font-semibold text-white">
                Open file
              </a>
            )}
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen((open! - 1 + photos.length) % photos.length);
                  }}
                  className="absolute left-1 rounded-full bg-white/10 p-3 text-white hover:bg-white/20"
                  aria-label="Previous photo"
                >
                  <ChevronLeft className="size-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen((open! + 1) % photos.length);
                  }}
                  className="absolute right-1 rounded-full bg-white/10 p-3 text-white hover:bg-white/20"
                  aria-label="Next photo"
                >
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
