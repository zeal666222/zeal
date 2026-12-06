"use client";
// =============================================================================
// AvatarUpload — premium file picker with preview + progress
// =============================================================================
// Drop-in for any <form> that has a hidden <input name="avatar">.
// Uploads to /api/upload with folder=avatars, then writes the returned URL
// into the hidden input so the parent form action picks it up on submit.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, X } from "lucide-react";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function getClientErrorMessage(value: unknown, depth = 0): string | null {
  if (depth > 3) return null;
  if (value instanceof Error && value.message.trim() && value.message !== "[object Object]") {
    return value.message;
  }
  if (typeof value === "string" && value.trim() && value !== "[object Object]") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["message", "error", "detail"]) {
      const message = getClientErrorMessage(record[key], depth + 1);
      if (message) return message;
    }
  }
  return null;
}


interface Props {
  /** Current avatar URL (full URL or storage key) — used as initial preview. */
  defaultValue?: string | null;
  /** Name of the hidden input to write the uploaded URL into. */
  inputName?: string;
  /** Size of the circular preview (Tailwind classes). */
  size?: "sm" | "md" | "lg";
  /** Fired the moment the file lands in storage, before the parent form submits.
   *  Lets callers optimistic-patch the store so the header chip swaps instantly. */
  onUploaded?: (url: string) => void;
  onCleared?: () => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

const SIZE_MAP = {
  sm: { ring: "w-16 h-16", icon: 14, overlay: "text-[8px]" },
  md: { ring: "w-24 h-24", icon: 18, overlay: "text-[9px]" },
  lg: { ring: "w-32 h-32", icon: 22, overlay: "text-[10px]" },
} as const;

export function AvatarUpload({
  defaultValue,
  inputName = "avatar",
  size = "md",
  onUploaded,
  onCleared,
  onUploadingChange,
  disabled = false,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadInProgress = useRef(false);
  const [preview, setPreview] = useState<string | null>(defaultValue ?? null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [viewerLoading, setViewerLoading] = useState(false);
  const viewerTriggerRef = useRef<HTMLElement | null>(null);

  const dim = SIZE_MAP[size];

  const closeViewer = useCallback(() => {
    setExpanded(false);
    setZoom(1);
    viewerTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
      if (event.key === "+" || event.key === "=") setZoom((value) => Math.min(4, value + 0.25));
      if (event.key === "-") setZoom((value) => Math.max(1, value - 0.25));
      if (event.key === "0") setZoom(1);
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [closeViewer, expanded]);

  const handleClick = useCallback(() => {
    if (!disabled && !uploadInProgress.current) fileRef.current?.click();
  }, [disabled]);

  const handleFile = useCallback(
    async (file: File) => {
      if (disabled || uploadInProgress.current) return;
      setError(null);

      // --- validation ---
      if (!ALLOWED_TYPES.has(file.type)) {
        setError("Only JPEG, PNG, or WebP images");
        return;
      }
      if (file.size > MAX_BYTES) {
        setError("Image must be under 5 MB");
        return;
      }

      // --- local preview ---
      const previousAvatar = inputRef.current?.value || null;
      const objectUrl = URL.createObjectURL(file);
      uploadInProgress.current = true;
      onUploadingChange?.(true);
      setPreview(objectUrl);

      // --- upload ---
      setUploading(true);
      setProgress(0);

      try {
        // Store the selected file itself. The full-size viewer must use the
        // original uploaded asset rather than a cropped or compressed preview.
        const payload = file;

        const form = new FormData();
        form.append("file", payload, payload.name || "avatar.jpg");
        form.append("folder", "avatars");

        // Simulate progress with XHR (fetch doesn't expose upload progress)
        const uploadedUrl = await new Promise<string>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/upload");

          xhr.upload.addEventListener("progress", (e) => {
            if (e.lengthComputable) {
              setProgress(Math.round((e.loaded / e.total) * 100));
            }
          });

          xhr.onload = () => {
            let json: unknown;
            try {
              json = JSON.parse(xhr.responseText);
            } catch {
              reject(new Error("Invalid upload response"));
              return;
            }

            if (xhr.status >= 200 && xhr.status < 300) {
              const url = json && typeof json === "object" && "url" in json
                ? json.url
                : null;
              if (typeof url !== "string" || !url.trim()) {
                reject(new Error("Upload response did not include a valid image URL"));
                return;
              }
              resolve(url);
            } else {
              const error = json && typeof json === "object" && "error" in json
                ? json.error
                : null;
              reject(new Error(getClientErrorMessage(error) ?? `Upload failed (${xhr.status})`));
            }
          };

          xhr.onerror = () => reject(new Error("Network error during upload"));
          xhr.send(form);
        });

        // Write URL into the hidden input so the form action picks it up
        if (inputRef.current) {
          inputRef.current.value = uploadedUrl;
        }
        setPreview(uploadedUrl);

        // Dispatch an input event so React controlled inputs stay in sync
        inputRef.current?.dispatchEvent(new Event("input", { bubbles: true }));

        // Optimistic broadcast — the profile-edit page uses this to swap the
        // header chip and profile-page hero before the server action returns.
        onUploaded?.(uploadedUrl);
      } catch (err) {
        setError(getClientErrorMessage(err) ?? "Upload failed");
        // Revert preview on failure
        setPreview(previousAvatar);
      } finally {
        uploadInProgress.current = false;
        onUploadingChange?.(false);
        setUploading(false);
        setProgress(0);
        // Clean up object URL to avoid memory leak
        URL.revokeObjectURL(objectUrl);
      }
    },
    [disabled, onUploaded, onUploadingChange],
  );

  const handleClear = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setPreview(null);
      setError(null);
      if (inputRef.current) inputRef.current.value = "";
      inputRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
      onCleared?.();
    },
    [onCleared],
  );

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Hidden input — always present so the form action receives the value */}
      <input ref={inputRef} type="hidden" name={inputName} defaultValue={defaultValue ?? ""} />

      {/* File input (invisible) */}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          // Reset so selecting the same file again triggers onChange
          e.target.value = "";
        }}
      />

      {/* Avatar ring */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={handleClick}
        onKeyDown={(event) => {
          if ((event.key === "Enter" || event.key === " ") && !disabled) {
            event.preventDefault();
            handleClick();
          }
        }}
        onDragOver={(e) => { e.preventDefault(); if (!disabled && !uploading) setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`relative ${dim.ring} rounded-full overflow-hidden
          bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)]
          ring-2 transition-all duration-200 active:scale-95 cursor-pointer
          flex items-center justify-center
          ${dragOver ? "ring-[var(--color-primary)] scale-105 shadow-lg shadow-[var(--color-primary)]/30" : "ring-transparent hover:ring-[var(--color-primary)]/40"}`}
        aria-label="Change avatar"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="Avatar preview"
            className="w-full h-full object-cover"
            onClick={(event) => {
              event.stopPropagation();
              if (!uploading) {
                viewerTriggerRef.current = event.currentTarget;
                setViewerLoading(true);
                setExpanded(true);
              }
            }}
          />
        ) : (
          <Camera size={dim.icon} className="text-white/80" />
        )}

        {/* Upload overlay — real progress ring, not just a spinner */}
        <AnimatePresence>
          {uploading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center"
            >
              <svg viewBox="0 0 44 44" className="absolute inset-0 w-full h-full -rotate-90">
                <circle cx="22" cy="22" r="20" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="2" />
                <circle
                  cx="22" cy="22" r="20" fill="none" stroke="white" strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 20}
                  strokeDashoffset={2 * Math.PI * 20 * (1 - progress / 100)}
                  style={{ transition: "stroke-dashoffset 200ms ease" }}
                />
              </svg>
              <span className={`${dim.overlay} font-black text-white`}>{progress}%</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Drag hint (only when not uploading) */}
        {!uploading && dragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 bg-[var(--color-primary)]/40 backdrop-blur-sm flex items-center justify-center text-white text-[10px] font-black tracking-widest"
          >
            RELEASE
          </motion.div>
        )}

        {/* Hover overlay (only when not uploading) */}
        {!uploading && (
          <div className="absolute inset-0 bg-black/0 hover:bg-black/40 transition-colors flex items-center justify-center opacity-0 hover:opacity-100">
            <Camera size={dim.icon} className="text-white" />
          </div>
        )}

        {/* Clear button */}
        {preview && !uploading && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg hover:bg-rose-600 transition-colors z-10"
            aria-label="Remove avatar"
          >
            <X size={10} />
          </button>
        )}
      </div>

      {/* Error message */}
      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="text-[10px] font-bold text-rose-400"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      {!uploading && !error && (
        <p className="text-[10px] text-muted-foreground text-center max-w-[220px] leading-tight">
          Click or drop · JPEG/PNG/WebP · up to 5 MB
          <br />
          <span className="opacity-70">Original image is preserved</span>
        </p>
      )}

      <AnimatePresence>
        {expanded && preview && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Full-size profile photo"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeViewer}
            onWheel={(event) => {
              event.preventDefault();
              setZoom((value) => Math.max(1, Math.min(4, value + (event.deltaY < 0 ? 0.25 : -0.25))));
            }}
          >
            {viewerLoading && <span className="absolute text-sm text-white/80">Loading image…</span>}
            <div className="max-h-[90vh] max-w-[90vw] overflow-auto rounded-2xl">
              <motion.img
                src={preview}
                alt="Full-size profile photo"
                className="max-h-[90vh] max-w-[90vw] object-contain shadow-2xl"
                style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
                initial={{ scale: 0.94 }}
                animate={{ scale: zoom }}
                exit={{ scale: 0.94 }}
                onLoad={() => setViewerLoading(false)}
                onError={() => setViewerLoading(false)}
                onDoubleClick={() => setZoom((value) => value === 1 ? 2 : 1)}
                onClick={(event) => event.stopPropagation()}
              />
            </div>
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/60 p-1 text-white">
              <button type="button" aria-label="Zoom out" className="px-3 py-1" onClick={(event) => { event.stopPropagation(); setZoom((value) => Math.max(1, value - 0.25)); }}>−</button>
              <button type="button" aria-label="Reset zoom" className="px-3 py-1 text-xs" onClick={(event) => { event.stopPropagation(); setZoom(1); }}>{Math.round(zoom * 100)}%</button>
              <button type="button" aria-label="Zoom in" className="px-3 py-1" onClick={(event) => { event.stopPropagation(); setZoom((value) => Math.min(4, value + 0.25)); }}>+</button>
            </div>
            <button
              type="button"
              aria-label="Close full-size profile photo"
              className="absolute right-5 top-5 rounded-full bg-white/15 p-3 text-white hover:bg-white/25"
              onClick={closeViewer}
            >
              <X size={20} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
