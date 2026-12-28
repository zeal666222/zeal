"use client";

import { useEffect, useRef, useState } from "react";
import { ATTACHMENT_BYTES, ATTACHMENT_LIMIT, ATTACHMENT_MIMES, type HumanAttachment } from "@/lib/chat/attachment-types";

interface DraftFile {
  id: string;
  file: File;
  uploaded?: HumanAttachment;
  error?: string;
}

export function useHumanAttachments(room: string | null, account: string) {
  const scope = JSON.stringify([room, account]);
  const [draft, setDraft] = useState<{ scope: string; files: DraftFile[] }>({ scope, files: [] });
  const [notice, setNotice] = useState<{ scope: string; message: string }>();
  const [busyScope, setBusyScope] = useState<string | null>(null);
  if (draft.scope !== scope) {
    setDraft({ scope, files: [] });
    setNotice(undefined);
    setBusyScope(null);
  }
  const lifecycle = useRef<{ scope: string; controller: AbortController; uploading: boolean } | null>(null);
  if (draft.scope !== scope) {
    setDraft({ scope, files: [] });
    setNotice(undefined);
    setBusyScope(null);
  }
  const files = draft.scope === scope ? draft.files : [];
  const update = (change: (old: DraftFile[]) => DraftFile[]) => {
    setDraft((current) => ({ scope, files: change(current.scope === scope ? current.files : []) }));
  };
  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = { scope, controller, uploading: false };
    return () => controller.abort();
  }, [scope]);

  const add = (selection: File[]) => {
    const valid = selection.filter((file) => file.size > 0 && file.size <= ATTACHMENT_BYTES &&
      ATTACHMENT_MIMES.some((mime) => file.type === mime));
    setNotice({ scope, message: valid.length !== selection.length
      ? "Choose PNG, JPEG, WebP, or TXT files up to 4 MB."
      : files.length + valid.length > ATTACHMENT_LIMIT ? "You can attach up to five files." : "" });
    const entries = valid.map((file) => ({ id: crypto.randomUUID(), file }));
    update((previous) => [...previous, ...entries].slice(0, ATTACHMENT_LIMIT));
  };

  const upload = async () => {
    const active = lifecycle.current;
    if (!room || !account || !active || active.scope !== scope || active.controller.signal.aborted || active.uploading) return null;
    const { signal } = active.controller;
    active.uploading = true;
    setBusyScope(scope);
    const completed: HumanAttachment[] = [];
    let failed = false;
    try {
      for (const entry of files) {
        if (signal.aborted) return null;
        if (entry.uploaded) {
          completed.push(entry.uploaded);
          continue;
        }
        const form = new FormData();
        form.set("id", entry.id);
        form.set("file", entry.file);
        try {
          const res = await fetch("/api/chat/" + encodeURIComponent(room) + "/attachments", { method: "POST", body: form, signal });
          const result = await res.json().catch(() => null);
          if (!res.ok || result?.attachment?.id !== entry.id) {
            throw new Error(result?.error ?? "Upload failed. Try sending again.");
          }
          if (signal.aborted) return null;
          completed.push(result.attachment);
          update((old) => old.map((item) => item.id === entry.id ? { ...item, uploaded: result.attachment, error: undefined } : item));
        } catch (error) {
          if (signal.aborted) return null;
          const message = error instanceof Error ? error.message : "Upload failed. Try sending again.";
          update((old) => old.map((item) => item.id === entry.id ? { ...item, error: message } : item));
          failed = true;
        }
      }
      return failed || signal.aborted ? null : completed;
    } finally {
      active.uploading = false;
      if (!signal.aborted) setBusyScope(null);
    }
  };

  return {
    files, add, upload, busy: busyScope === scope,
    notice: notice?.scope === scope ? notice.message : "",
    remove: (id: string) => update((old) => old.filter((entry) => entry.id !== id)),
    clearSent: (ids: string[]) => {
      if (lifecycle.current?.scope === scope && !lifecycle.current.controller.signal.aborted) {
        update((old) => old.filter((entry) => !ids.includes(entry.id)));
      }
    },
  };
}
