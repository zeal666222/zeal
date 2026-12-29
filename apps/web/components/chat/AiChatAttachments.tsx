"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Paperclip, Download, Trash2, RefreshCw, X, FileText, Loader2 } from "lucide-react";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const ACCEPT_ATTR =
  ".pdf,.txt,.csv,.docx,.xlsx,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/png,image/jpeg,image/webp";

const ALLOWED_EXTS = new Set(["pdf", "txt", "csv", "docx", "xlsx", "png", "jpg", "jpeg", "webp"]);

export interface AiAttachment {
  id: string;
  conversationId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
}

interface PendingUpload {
  localId: string;
  file: File;
  status: "uploading" | "error";
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFileClient(file: File): string | null {
  const parts = file.name.split(".");
  const ext = parts.length > 1 ? parts.pop()!.toLowerCase() : "";
  if (!ALLOWED_EXTS.has(ext)) {
    return `Unsupported file type ".${ext || "none"}"`;
  }
  if (file.size <= 0) return "File is empty";
  if (file.size > MAX_BYTES) return "File exceeds 10 MB limit";
  return null;
}

function isAiRoom(id: string): boolean {
  return id.startsWith("ai-") || id.startsWith("ai_");
}

export function AiChatAttachmentsPanel({
  conversationId,
  disabled,
  onSelectionChange,
}: {
  conversationId: string;
  disabled?: boolean;
  /** Called with up to 5 uploaded ready attachment IDs for the active conversation. */
  onSelectionChange?: (ids: string[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const activeConvRef = useRef(conversationId);
  activeConvRef.current = conversationId;

  const fetchAttachments = useCallback(async (convId: string) => {
    if (!isAiRoom(convId)) {
      setAttachments([]);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(convId)}/attachments`, {
        cache: "no-store",
      });
      if (activeConvRef.current !== convId) return;
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 404) {
          setLoadError(
            "Attachments API not found on the active chat worker. Run local wrangler dev on port 8788 and set CHAT_WORKER_URL=http://127.0.0.1:8788 in apps/web/.env.local.",
          );
        } else {
          setLoadError(err.error ?? (res.status === 401 ? "Sign in required" : "Could not load files"));
        }
        return;
      }
      const data = await res.json();
      setAttachments(Array.isArray(data.attachments) ? data.attachments : []);
    } catch {
      if (activeConvRef.current === convId) setLoadError("Network error loading files");
    } finally {
      if (activeConvRef.current === convId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPending([]);
    setAttachments([]);
    setLoadError(null);
    onSelectionChange?.([]);
    if (open) {
      void fetchAttachments(conversationId);
    }
  }, [conversationId, open, fetchAttachments, onSelectionChange]);

  useEffect(() => {
    if (!onSelectionChange) return;
    const ids = [...new Set(attachments.map((a) => a.id))].slice(0, 5);
    onSelectionChange(ids);
  }, [attachments, onSelectionChange]);

  const uploadSingle = useCallback(async (convId: string, file: File, localId: string) => {
    const validationErr = validateFileClient(file);
    if (validationErr) {
      setPending((prev) =>
        prev.map((p) => (p.localId === localId ? { ...p, status: "error", error: validationErr } : p)),
      );
      return;
    }

    const form = new FormData();
    form.set("file", file, file.name);
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(convId)}/attachments`, {
        method: "POST",
        body: form,
      });
      if (activeConvRef.current !== convId) return;
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setPending((prev) =>
          prev.map((p) =>
            p.localId === localId ? { ...p, status: "error", error: err.error ?? "Upload failed" } : p,
          ),
        );
        return;
      }
      const data = await res.json();
      setPending((prev) => prev.filter((p) => p.localId !== localId));
      if (data.attachment) {
        setAttachments((prev) => [data.attachment as AiAttachment, ...prev]);
      }
    } catch {
      if (activeConvRef.current !== convId) return;
      setPending((prev) =>
        prev.map((p) =>
          p.localId === localId ? { ...p, status: "error", error: "Network error" } : p,
        ),
      );
    }
  }, []);

  const handleFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (!list.length || !isAiRoom(conversationId)) return;
      setOpen(true);
      const convId = conversationId;
      for (const file of list) {
        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        setPending((prev) => [{ localId, file, status: "uploading" }, ...prev]);
        void uploadSingle(convId, file, localId);
      }
    },
    [conversationId, uploadSingle],
  );

  const handleDelete = useCallback(
    async (att: AiAttachment) => {
      if (!window.confirm(`Delete "${att.originalFilename}"?`)) return;
      setDeletingId(att.id);
      try {
        const res = await fetch(
          `/api/chat/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(att.id)}`,
          { method: "DELETE" },
        );
        if (res.ok) {
          setAttachments((prev) => prev.filter((a) => a.id !== att.id));
        } else {
          setLoadError("Could not delete file");
        }
      } catch {
        setLoadError("Network error deleting file");
      } finally {
        setDeletingId(null);
      }
    },
    [conversationId],
  );

  const hasValidRoom = isAiRoom(conversationId);

  return (
    <div
      className="relative"
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled && e.dataTransfer.files?.length) {
          handleFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="hidden"
        aria-label="Upload chat attachment"
        onChange={(e) => {
          if (e.target.files?.length) handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled || !hasValidRoom}
          onClick={() => inputRef.current?.click()}
          title={
            hasValidRoom
              ? "Attach files (PDF, TXT, CSV, DOCX, XLSX, PNG, JPG, WEBP — max 10 MB)"
              : "Send a message first to attach files"
          }
          aria-label="Attach files"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-amber-100/80 transition hover:bg-white/10 hover:text-amber-100 disabled:opacity-40"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-full px-2 py-1 text-[11px] text-amber-100/60 transition hover:bg-white/10 hover:text-amber-100"
          aria-expanded={open}
        >
          {attachments.length > 0 ? `Files (${attachments.length})` : "Files"}
        </button>
      </div>

      {open && (
        <div
          className={`absolute bottom-12 left-0 z-30 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border p-3 shadow-2xl ${
            dragging
              ? "border-amber-400/70 bg-zinc-900"
              : "border-white/15 bg-zinc-950"
          }`}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-100">Conversation Files</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-amber-100 hover:bg-white/15"
              >
                + Add
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close files panel"
                className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p className="mb-2 text-[10px] leading-snug text-white/45">
            Max 10 MB per file. TXT &amp; CSV are AI-readable; PDF, DOCX, XLSX &amp; images require configured extractor/vision services.
          </p>

          {loadError && (
            <div className="mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[11px] text-red-200">
              {loadError}
            </div>
          )}

          {pending.length > 0 && (
            <div className="mb-2 space-y-1.5">
              {pending.map((p) => (
                <div
                  key={p.localId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-white/90">{p.file.name}</div>
                    <div className={p.status === "error" ? "text-red-300" : "text-white/50"}>
                      {p.status === "uploading" ? "Uploading..." : p.error ?? "Failed"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {p.status === "uploading" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-200" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPending((prev) =>
                            prev.map((item) =>
                              item.localId === p.localId ? { ...item, status: "uploading", error: undefined } : item,
                            ),
                          );
                          void uploadSingle(conversationId, p.file, p.localId);
                        }}
                        title="Retry upload"
                        aria-label="Retry upload"
                        className="rounded p-1 text-amber-200 hover:bg-white/10"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPending((prev) => prev.filter((item) => item.localId !== p.localId))}
                      title="Remove"
                      aria-label="Remove pending file"
                      className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="max-h-52 space-y-1.5 overflow-y-auto">
            {loading ? (
              <div className="py-4 text-center text-[11px] text-white/50">Loading files...</div>
            ) : attachments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 py-4 text-center text-[11px] text-white/45">
                Drop files here or click + Add
              </div>
            ) : (
              attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[11px]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-amber-200/80" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-white/90">{att.originalFilename}</div>
                      <div className="text-[10px] text-white/45">{formatBytes(att.sizeBytes)}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={`/api/chat/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(att.id)}`}
                      download={att.originalFilename}
                      title="Download"
                      aria-label={`Download ${att.originalFilename}`}
                      className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === att.id}
                      onClick={() => void handleDelete(att)}
                      title="Delete"
                      aria-label={`Delete ${att.originalFilename}`}
                      className="rounded p-1 text-red-300/80 hover:bg-red-500/15 hover:text-red-200 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
