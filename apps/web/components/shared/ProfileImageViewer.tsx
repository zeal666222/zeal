"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export function ProfileImageViewer({
  src,
  thumbnailSrc,
  alt,
  className,
}: {
  src: string;
  thumbnailSrc?: string;
  alt: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setZoom(1);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "+" || event.key === "=") setZoom((z) => Math.min(4, z + 0.25));
      if (event.key === "-") setZoom((z) => Math.max(1, z - 0.25));
      if (event.key === "0") setZoom(1);
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
    };
  }, [close, open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`View ${alt} full size`}
        className={`block cursor-zoom-in ${className ?? ""}`}
        onClick={() => { setLoading(true); setOpen(true); }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbnailSrc ?? src} alt={alt} className="h-full w-full object-cover" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${alt} full-size viewer`}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          onClick={close}
          onWheel={(event) => {
            event.preventDefault();
            setZoom((z) => Math.max(1, Math.min(4, z + (event.deltaY < 0 ? 0.25 : -0.25))));
          }}
        >
          {loading && <span className="absolute text-sm text-white/80">Loading image…</span>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-h-[90vh] max-w-[90vw] object-contain transition-transform"
            style={{ transform: `scale(${zoom})` }}
            onLoad={() => setLoading(false)}
            onError={() => setLoading(false)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={() => setZoom((z) => z === 1 ? 2 : 1)}
          />
          <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 gap-2 rounded-full bg-black/60 p-1 text-white">
            <button type="button" aria-label="Zoom out" className="px-3 py-1" onClick={() => setZoom((z) => Math.max(1, z - 0.25))}>−</button>
            <button type="button" aria-label="Reset zoom" className="px-3 py-1 text-xs" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button type="button" aria-label="Zoom in" className="px-3 py-1" onClick={() => setZoom((z) => Math.min(4, z + 0.25))}>+</button>
          </div>
          <button type="button" aria-label="Close image viewer" className="absolute right-5 top-5 rounded-full bg-white/15 p-3 text-white" onClick={close}>
            <X size={20} />
          </button>
        </div>
      )}
    </>
  );
}
