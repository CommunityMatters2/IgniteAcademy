"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Avatar } from "@/components/ui/avatar";
import { FilePicker } from "@/components/ui/file-picker";
import { SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { createPostAction } from "@/actions/feed";

const MAX = 2000;

function ComposerForm({ canPin }: { canPin: boolean }) {
  const [text, setText] = useState("");
  return (
    <ActionForm action={createPostAction} className="space-y-4" onReset={() => setText("")}>
      <Textarea
        name="body"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX}
        rows={4}
        autoFocus
        placeholder="Share a win, a shout-out, a photo from IGNITE, or what you're working on…"
      />
      <p className="-mt-2 text-right text-xs text-muted tabular-nums">
        {text.length}/{MAX}
      </p>
      <FilePicker name="image" accept="image/*" compact label="Add a photo" hint="Optional · JPG, PNG or HEIC · max 4 MB" />
      {canPin && <Switch name="pinned" label="Pin to the top" description="Pinned posts stay above everything else." />}
      <SubmitButton block size="lg" pendingText="Posting…">
        Post
      </SubmitButton>
    </ActionForm>
  );
}

/** "What's on your mind?" bar that opens the post sheet. */
export function Composer({ name, avatarKey, canPin = false }: { name: string; avatarKey: string | null; canPin?: boolean }) {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-3xl border border-border bg-surface p-3 shadow-card">
      <Avatar name={name} avatarKey={avatarKey} size={44} />
      <Sheet
        title="Create a post"
        description="Everyone in IGNITE can see this. Keep it kind and school-appropriate."
        trigger={
          <button
            type="button"
            className="h-11 flex-1 rounded-full border border-border bg-surface-2 px-4 text-left text-[15px] text-muted transition-colors hover:border-brand"
          >
            Share something with IGNITE…
          </button>
        }
      >
        <ComposerForm canPin={canPin} />
      </Sheet>
      <Sheet
        title="Post a photo"
        description="Everyone in IGNITE can see this. Keep it kind and school-appropriate."
        trigger={
          <button
            type="button"
            aria-label="Post a photo"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand hover:bg-brand hover:text-brand-fg"
          >
            <ImagePlus className="size-5" />
          </button>
        }
      >
        <ComposerForm canPin={canPin} />
      </Sheet>
    </div>
  );
}
