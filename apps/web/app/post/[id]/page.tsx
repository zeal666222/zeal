"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Post Detail — real data with reactions
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  ArrowLeft, Heart, Loader2, MessageCircle, Share2,
} from "lucide-react";
import { getImageUrl } from "@/lib/storage/r2";
import { CommentThread } from "@/components/feed/CommentThread";
import { useAuthGuard } from "@/hooks/useAuthGuard";

interface PostData {
  id: string;
  content: string;
  mediaUrls: string[] | null;
  cheerCount: number;
  isCheered: boolean;
  commentCount: number;
  createdAt: string;
  author: {
    id: string;
    username: string | null;
    name: string | null;
    avatar: string | null;
  } | null;
}

export default function PostDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { guard } = useAuthGuard();
  const [post, setPost] = useState<PostData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cheered, setCheered] = useState(false);
  const [cheers, setCheers] = useState(0);
  const [cheering, setCheering] = useState(false);

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/posts/${params.id}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Not found");
        const data = (await res.json()) as { post: PostData };
        if (!cancelled) {
          setPost(data.post);
          setCheers(data.post.cheerCount);
          setCheered(data.post.isCheered);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [params.id]);

  const handleCheer = () => {
    if (!post || cheering) return;
    guard(async () => {
      setCheering(true);
      try {
        const res = await fetch(`/api/posts/${post.id}/cheer`, {
          method: "POST",
        });
        const data = await res.json().catch(() => ({})) as {
          cheered?: boolean;
          cheers?: number;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? `Could not update like (${res.status})`);
        if (typeof data.cheered !== "boolean" || typeof data.cheers !== "number") {
          throw new Error("Unexpected response while updating like");
        }
        setCheered(data.cheered);
        setCheers(data.cheers);
      } finally {
        setCheering(false);
      }
    });
  };

  const handleShare = async () => {
    if (!post) return;
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ url, title: "Post on Zeal" });
      else await navigator.clipboard.writeText(url);
    } catch { /* user cancelled */ }
  };

  if (loading) {
    return (
      <div className="min-h-screen-app bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="min-h-screen-app bg-background flex items-center justify-center p-6">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">{error ?? "Post not found"}</p>
          <button
            onClick={() => router.push("/")}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white text-sm font-black"
          >
            Back to feed
          </button>
        </div>
      </div>
    );
  }

  const author = post.author;
  const displayName = author?.name || author?.username || "Anonymous";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen-app bg-background pb-24">
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-xl border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center">
          <button
            onClick={() => router.back()}
            className="p-2 rounded-xl hover:bg-surface-raised"
            aria-label="Back"
          >
            <ArrowLeft size={16} />
          </button>
        </div>
      </div>

      <motion.article
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto px-4 pt-6"
      >
        <header className="flex items-center gap-3 mb-4">
          <Link
            href={author?.id ? `/profile?userId=${author.id}` : "#"}
            className="relative w-12 h-12 rounded-full overflow-hidden bg-surface-raised flex items-center justify-center font-black text-foreground"
          >
            {author?.avatar ? (
              <Image src={author.avatar} alt="" fill sizes="64px" className="object-cover" />
            ) : (
              initial
            )}
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-foreground truncate">{displayName}</p>
            {author?.username && (
              <p className="text-xs text-muted-foreground font-mono">@{author.username}</p>
            )}
          </div>
        </header>

        {post.mediaUrls && post.mediaUrls.length > 0 && (
          <div className="rounded-3xl overflow-hidden border border-border mb-4">
            <img
              src={getImageUrl(post.mediaUrls[0], "detail")}
              alt=""
              className="w-full h-auto"
            />
          </div>
        )}

        <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap break-words">
          {post.content}
        </p>

        <footer className="flex items-center gap-6 mt-6 pt-4 border-t border-border">
          <button
            onClick={handleCheer}
            disabled={cheering}
            className={`flex items-center gap-1.5 text-sm font-bold transition-colors ${
              cheered ? "text-rose-400" : "text-muted-foreground hover:text-rose-400"
            } disabled:opacity-50`}
          >
            <Heart size={16} className={cheered ? "fill-rose-400" : ""} />
            {cheers}
          </button>
          <span className="flex items-center gap-1.5 text-sm font-bold text-muted-foreground">
            <MessageCircle size={16} />
            {post.commentCount}
          </span>
          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"
          >
            <Share2 size={16} /> Share
          </button>
        </footer>

        <p className="mt-6 text-[10px] uppercase tracking-widest text-muted-foreground font-black">
          {new Date(post.createdAt).toLocaleString("en-IN")}
        </p>

        <div className="mt-8 pt-6 border-t border-border">
          <h2 className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-4">
            Comments
          </h2>
          <CommentThread postId={post.id} />
        </div>
      </motion.article>
    </div>
  );
}
