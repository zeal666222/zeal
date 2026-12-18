"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Post Detail — real data with reactions
// ═══════════════════════════════════════════════════════════════════════════════

import { useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useChannel, type BroadcastChange } from "@zeal/realtime";
import Link from "next/link";
import { ReportMenu } from "@/components/feed/ReportMenu";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  ArrowLeft, Heart, Loader2, MessageCircle, Share2,
} from "lucide-react";
import { getImageUrl } from "@/lib/storage/r2";
import { CommentThread, usePostComments } from "@/components/feed/CommentThread";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { usePostCheer } from "@/hooks/usePostCheer";

interface PostData {
  id: string;
  content: string;
  mediaUrls: string[] | null;
  cheerCount: number;
  cheered: boolean;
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
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  return <PostDetail key={`${id}:${user?.id ?? "guest"}`} id={id} viewerId={user?.id} />;
}

function PostDetail({ id, viewerId }: { id: string; viewerId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const key = ["post", id, viewerId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }): Promise<{ post: PostData }> => {
      const response = await fetch(`/api/posts/${id}`, { cache: "no-store", signal });
      if (!response.ok) throw new Error(response.status === 404 ? "Post not found" : "Could not load post");
      return response.json();
    },
    retry: false,
    refetchOnReconnect: "always",
  });
  const thread = usePostComments(id);
  const post = query.data?.post;

  const cheer = usePostCheer(id, post ?? { cheered: false, cheerCount: 0 }, (state) => {
    queryClient.setQueryData<{ post: PostData }>(key, (old) => old && ({ post: { ...old.post, ...state } }));
  }, () => Promise.all([
    queryClient.invalidateQueries({ queryKey: key }),
    queryClient.invalidateQueries({ queryKey: ["feed"] }),
  ]));

  useChannel<BroadcastChange<Partial<PostData>>>({
    channel: "feed:posts",
    event: "*",
    onMessage: useCallback(({ record, old_record }) => {
      if ((record?.id ?? old_record?.id) !== id) return;
      void queryClient.invalidateQueries({ queryKey: ["post", id] });
      if (record?.commentCount !== undefined || !record) {
        void queryClient.invalidateQueries({ queryKey: ["comments", id] });
      }
    }, [id, queryClient]),
  });

  const handleShare = async () => {
    if (!post) return;
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ url, title: "Post on Zeal" });
      else await navigator.clipboard.writeText(url);
    } catch { /* user cancelled */ }
  };

  if (query.isPending) {
    return (
      <div className="min-h-screen-app bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
      </div>
    );
  }

  if (query.isError || !post) {
    return (
      <div className="min-h-screen-app bg-background flex items-center justify-center p-6">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">{query.error?.message ?? "Post not found"}</p>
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
            onClick={cheer.toggle}
            disabled={cheer.pending}
            aria-pressed={cheer.cheered}
            aria-label={cheer.cheered ? "Remove cheer" : "Cheer"}
            className={`flex items-center gap-1.5 text-sm font-bold transition-colors ${
              cheer.cheered ? "text-rose-400" : "text-muted-foreground hover:text-rose-400"
            }`}
          >
            <Heart size={16} className={cheer.cheered ? "fill-rose-400" : ""} />
            {cheer.cheerCount}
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
          <ReportMenu postId={post.id} />
        </footer>
        {cheer.failed && <p role="alert" className="mt-2 text-sm text-red-500">Could not update your cheer. Please try again.</p>}

        <p className="mt-6 text-[10px] uppercase tracking-widest text-muted-foreground font-black">
          {new Date(post.createdAt).toLocaleString("en-IN")}
        </p>

        <div className="mt-8 pt-6 border-t border-border">
          <h2 className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-4">
            Comments
          </h2>
          <CommentThread postId={post.id} thread={thread} />
        </div>
      </motion.article>
    </div>
  );
}
