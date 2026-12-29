"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Create Post — with post limit UI + image upload
// ═══════════════════════════════════════════════════════════════════════════════

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertCircle, ArrowLeft, ImageIcon, Loader2, Send, Sparkles, X,
} from "lucide-react";
import { createPostAction, type PostActionState } from "@/actions/profile";
import { toast } from "@/components/ui/toaster";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { preparePostImage, POST_IMAGE_TYPES } from "@/lib/storage/post-image";

interface LimitInfo {
  canPost: boolean;
  limit: number;
  current: number;
  remaining: number;
}

function getUploadError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return null;
  const error = payload.error;
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = error.message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return null;
}

async function uploadPostImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.set("file", await preparePostImage(file));
  fd.set("folder", "posts");
  const response = await fetch("/api/upload", { method: "POST", body: fd }).catch(() => {
    throw new Error("Image upload failed. Check your connection and try again.");
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(getUploadError(data) ?? (response.status === 413
      ? "The photo is too large to upload. Choose a smaller photo."
      : `Image upload failed (${response.status}).`));
  }
  const url = data && typeof data === "object" && "url" in data ? data.url : null;
  if (typeof url !== "string" || !url.trim()) throw new Error("Upload returned no image URL.");
  return url;
}

export default function CreatePage() {
  const router = useRouter();
  const { isLoading: authLoading, requestSelfProfile } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [locationTag, setLocationTag] = useState("");
  const [limit, setLimit] = useState<LimitInfo | null>(null);
  const [loadingLimit, setLoadingLimit] = useState(true);
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const publishing = useRef(false);
  const publishRequestId = useRef<string | null>(null);

  const [state, formAction, isPending] = useActionState<PostActionState | null, FormData>(
    async (previous, formData) => {
      try {
        publishRequestId.current ??= crypto.randomUUID();
        formData.set("publishRequestId", publishRequestId.current);
        let urls = mediaUrls;
        if (file && urls.length === 0) {
          try {
            urls = [await uploadPostImage(file)];
            setMediaUrls(urls);
          } catch (error) {
            return { ok: false, code: "UPLOAD_FAILED", error: error instanceof Error ? error.message : "Image upload failed." };
          }
        }
        if (urls.length > 0) formData.set("mediaUrls", JSON.stringify(urls));
        const result = await createPostAction(previous, formData);
        if (!result.ok && result.code === "POST_UPLOAD_EXPIRED") setMediaUrls([]);
        return result;
      } catch {
        return { ok: false, code: "PUBLISH_FAILED", error: "Could not publish the post. Please try again." };
      } finally {
        publishing.current = false;
      }
    },
    null,
  );

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    void requestSelfProfile<{ canPost: LimitInfo }>()
      .then((result) => {
        if (active) setLimit(result.ok ? result.data.canPost : null);
      })
      .catch(() => {
        // The server checks the posting limit when the draft is submitted.
        if (active) setLimit(null);
      })
      .finally(() => {
        if (active) setLoadingLimit(false);
      });
    return () => { active = false; };
  }, [authLoading, requestSelfProfile]);

  useEffect(() => {
    if (previewUrl) return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function selectFile(nextFile: File | null) {
    setFile(nextFile);
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : null);
    setMediaUrls([]);
  }

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Post published", variant: "success" });
      const timer = setTimeout(() => router.push("/profile"), 900);
      return () => clearTimeout(timer);
    }
  }, [state, router]);

  if (loadingLimit) {
    return (
      <div className="min-h-screen-app bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  const isBlocked = limit && !limit.canPost;
  const locked = isPending || state?.ok === true;
  const cannotPublish = isBlocked || locked || (!caption.trim() && !file);

  return (
    <div className="min-h-screen-app bg-background pb-24">
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-xl border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <button
            type="button"
            disabled={locked}
            onClick={() => router.back()}
            className="p-2 rounded-xl hover:bg-surface-raised active:scale-95 transition-all"
            aria-label="Back"
          >
            <ArrowLeft size={16} />
          </button>
          <h1 className="text-sm font-black text-foreground">New post</h1>
          <div className="w-8" />
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-6">
        {isBlocked && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold flex items-start gap-2"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>
              You&apos;ve reached your post limit ({limit?.limit}). Delete a post
              from your profile to create a new one.
            </span>
          </motion.div>
        )}

        {!isBlocked && limit && (
          <div className="mb-6 p-3 rounded-2xl bg-surface border border-border text-xs text-muted-foreground flex items-center gap-2">
            <Sparkles size={12} className="text-[var(--color-luxury-gold)]" />
            <span>
              {limit.remaining} of {limit.limit} posts remaining
            </span>
          </div>
        )}

        <form
          action={formAction}
          aria-busy={isPending}
          onSubmit={(event) => {
            if (cannotPublish || publishing.current) event.preventDefault();
            else publishing.current = true;
          }}
          className="space-y-5"
        >
          <div
            onClick={() => !isBlocked && !locked && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-3xl p-8 text-center transition-colors
              ${isBlocked ? "border-border opacity-50 cursor-not-allowed"
                          : "border-border hover:border-[var(--color-primary)] cursor-pointer"}`}
          >
            {file && previewUrl ? (
              <div className="relative">
                {/* The preview points to a local blob URL. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="max-h-96 mx-auto rounded-2xl object-contain"
                />
                <button
                  type="button"
                  disabled={locked}
                  onClick={(e) => { e.stopPropagation(); selectFile(null); }}
                  className="absolute top-2 right-2 p-2 bg-black/60 rounded-full text-white hover:bg-black/80"
                  aria-label="Remove image"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="py-8">
                <ImageIcon size={40} className="mx-auto text-muted-foreground mb-3" />
                <p className="text-sm text-foreground font-bold mb-1">
                  Tap to upload a photo
                </p>
                <p className="text-[10px] text-muted-foreground">
                  JPG, PNG, WEBP · Max 5 MB
                </p>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={POST_IMAGE_TYPES.join(",")}
              disabled={locked}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) selectFile(f);
                e.target.value = "";
              }}
              className="hidden"
            />
          </div>

          <div>
            <label htmlFor="caption" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
              Caption
            </label>
            <textarea
              id="caption"
              name="content"
              disabled={locked}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a caption…"
              rows={4}
              maxLength={2200}
              className="w-full px-4 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground resize-none placeholder:text-muted-foreground outline-none focus:border-[var(--color-primary)] transition-colors"
            />
            <p className="text-[10px] text-muted-foreground mt-1.5">
              {caption.length} / 2200
            </p>
          </div>

          <div>
            <label htmlFor="locationTag" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
              Location (optional)
            </label>
            <input
              id="locationTag"
              name="locationTag"
              type="text"
              disabled={locked}
              value={locationTag}
              onChange={(e) => setLocationTag(e.target.value)}
              placeholder="Mumbai, India"
              maxLength={100}
              className="w-full px-4 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--color-primary)] transition-colors"
            />
          </div>

          {state && !state.ok && (
            <div role="alert" className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold">
              {state.error}
            </div>
          )}

          <button
            type="submit"
            disabled={cannotPublish}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white font-black text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isPending ? (
              <><Loader2 size={16} className="animate-spin" /> Publishing…</>
            ) : (
              <><Send size={16} /> Publish</>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
