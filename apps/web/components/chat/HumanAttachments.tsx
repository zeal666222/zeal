"use client";

import { useRef, useState } from "react";
import { Download, Paperclip, X } from "lucide-react";
import type { useHumanAttachments } from "@/hooks/use-human-attachments";
import { ATTACHMENT_LIMIT, ATTACHMENT_MIMES, type HumanAttachment } from "@/lib/chat/attachment-types";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

type Draft = ReturnType<typeof useHumanAttachments>;

export function AttachmentPicker({ draft, disabled }: { draft: Draft; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" className="hidden" multiple accept={ATTACHMENT_MIMES.join(",")}
      disabled={disabled} aria-label="Choose chat attachments" onChange={(event) => {
        draft.add(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = "";
      }} />
    <button type="button" aria-label="Attach files" title="Attach images or text files"
      disabled={disabled || draft.files.length >= ATTACHMENT_LIMIT} onClick={() => input.current?.click()}
      className="size-10 shrink-0 rounded-full flex items-center justify-center border border-current/20 disabled:opacity-40">
      <Paperclip size={17} />
    </button>
  </>;
}

export function AttachmentDrafts({ draft, disabled }: { draft: Draft; disabled: boolean }) {
  if (!draft.files.length && !draft.notice) return null;
  return <div className="mb-2 space-y-1 text-xs">
    {draft.notice && <p role="status">{draft.notice}</p>}
    {!!draft.files.length && <ul className="flex flex-wrap gap-2" aria-label="Selected files">
      {draft.files.map(({ id, file, uploaded, error }) => <li key={id} className="min-w-0 max-w-full rounded-lg border border-current/20 px-2 py-1">
        <span className="flex items-center gap-2">
          <span className="truncate" title={file.name}>{file.name}</span>
          {uploaded && <span className="shrink-0">Ready</span>}
          <button type="button" className="p-1" disabled={disabled} aria-label={"Remove " + file.name}
            onClick={() => draft.remove(id)}><X size={14} /></button>
        </span>
        {error && <p role="alert" className="max-w-64">{error}</p>}
      </li>)}
    </ul>}
    {draft.busy && <p role="status">Uploading attachments…</p>}
  </div>;
}

function AttachmentItem({ href, file }: { href: string; file: HumanAttachment }) {
  const [failed, setFailed] = useState(false);
  return <li className="min-w-0">
    {file.mime.startsWith("image/") && (failed
      ? <button type="button" className="underline" onClick={() => setFailed(false)}>Retry image preview</button>
      // Authenticated media must load directly from the same origin, bypassing the image optimizer.
      // eslint-disable-next-line @next/next/no-img-element
      : <img src={href} alt={file.name} loading="lazy" onError={() => setFailed(true)}
        className="max-h-60 max-w-full rounded-lg object-contain" />)}
    <a href={href + "&download=1"} download={file.name} className="flex items-center gap-2 py-1 text-xs underline">
      <Download size={14} className="shrink-0" /><span className="break-all">{file.name}</span>
    </a>
  </li>;
}

export function HumanAttachments({ room, files }: { room: string; files?: HumanAttachment[] }) {
  if (!files?.length || !isChatRoomUuid(room)) return null;
  return <ul className="space-y-2" aria-label="Message attachments">
    {files.filter((file) => isChatRoomUuid(file.id) && ATTACHMENT_MIMES.some((mime) => mime === file.mime)).map((file) =>
      <AttachmentItem key={file.id} file={file} href={"/api/chat/" + room + "/attachments?attachment=" + file.id} />)}
  </ul>;
}
