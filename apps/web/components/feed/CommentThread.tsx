"use client";

import { useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageCircle, Send } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Avatar, AvatarImage, AvatarFallback, Button } from "@zeal/ui";
import { useAuthGuard } from "@/hooks/useAuthGuard";

interface Comment {
  id: string;
  content: string;
  parentId: string | null;
  createdAt: string;
  author: { id: string; username: string | null; name?: string | null; avatar?: string | null } | null;
}

interface Cursor {
  createdAt: string;
  id: string;
}

interface CommentPage {
  comments: Comment[];
  nextCursor: Cursor | null;
}

function authorName(comment: Comment) {
  return comment.author?.username ? `@${comment.author.username}` : comment.author?.name || "Unknown author";
}

const commentKey = (postId: string) => ["comments", postId, "pages"] as const;
const commentUrl = (postId: string) => `/api/posts/${postId}/comments`;

export function usePostComments(postId: string) {
  return useInfiniteQuery({
    queryKey: commentKey(postId),
    queryFn: async ({ pageParam, signal }): Promise<CommentPage> => {
      const query = pageParam
        ? "?" + new URLSearchParams({ before: pageParam.createdAt, beforeId: pageParam.id })
        : "";
      const res = await fetch(commentUrl(postId) + query, { signal, cache: "no-store" });
      if (!res.ok) throw new Error("Could not load comments");
      return res.json();
    },
    initialPageParam: null as Cursor | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchOnReconnect: "always",
  });
}

export function CommentThread({ postId, thread }: { postId: string; thread: ReturnType<typeof usePostComments> }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [parent, setParent] = useState<Comment | null>(null);
  const submissionId = useRef<string | null>(null);
  const sending = useRef(false);
  const { isAuthenticated, guard } = useAuthGuard();

  const send = useMutation({
    mutationFn: async (input: { content: string; commentId: string; parentId?: string }) => {
      const res = await fetch(commentUrl(postId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(res.status === 400 && input.parentId
          ? "This reply could not be saved. The parent comment may have been removed."
          : "Could not save your comment. Please try again.");
      }
    },
    onSuccess: () => {
      submissionId.current = null;
      setText("");
      setParent(null);
    },
    onSettled: async () => {
      try {
        await Promise.all([
          qc.invalidateQueries({ queryKey: commentKey(postId) }),
          qc.invalidateQueries({ queryKey: ["post", postId] }),
          qc.invalidateQueries({ queryKey: ["feed"] }),
        ]);
      } finally {
        sending.current = false;
      }
    },
  });

  function selectParent(value: Comment | null) {
    submissionId.current = null;
    send.reset();
    setParent(value);
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const content = text.trim();
    if (!content || sending.current) return;
    guard(() => {
      const commentId = submissionId.current ?? crypto.randomUUID();
      submissionId.current = commentId;
      sending.current = true;
      send.mutate({ content, commentId, parentId: parent?.id });
    });
  };

  if (thread.isPending) {
    return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" aria-label="Loading comments" /></div>;
  }

  const comments = thread.data?.pages.flatMap((page) => page.comments) ?? [];
  const byId = new Map(comments.map((comment) => [comment.id, comment]));

  return (
    <div className="space-y-4">
      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="space-y-2">
          {parent && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              Replying to {authorName(parent)}
              <button type="button" className="underline" disabled={send.isPending} onClick={() => selectParent(null)}>
                Cancel
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(event) => {
                submissionId.current = null;
                send.reset();
                setText(event.target.value);
              }}
              aria-label={parent ? "Write a reply" : "Write a comment"}
              placeholder={parent ? "Add a reply…" : "Add a comment…"}
              className="min-w-0 flex-1 px-4 py-3 rounded-xl bg-surface border border-border text-muted-foreground focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
              maxLength={1000}
              disabled={send.isPending}
            />
            <Button type="submit" variant="primary" aria-label="Send comment" disabled={!text.trim() || send.isPending}>
              {send.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
          {send.error && <p role="alert" className="text-sm text-red-500">{send.error.message}</p>}
        </form>
      ) : (
        <div className="text-center py-4 px-6 rounded-xl bg-surface border border-border">
          <MessageCircle className="w-6 h-6 mx-auto mb-2 text-[var(--color-subtle-foreground)]" />
          <p className="text-sm text-muted-foreground mb-3">Log in to join the conversation</p>
          <Button variant="primary" size="sm" onClick={() => guard(() => {})}>Log in to comment</Button>
        </div>
      )}

      {thread.isError && (
        <div role="alert" className="text-sm text-red-500">
          Could not load comments.{" "}
          <button className="underline" onClick={() => void (thread.isFetchNextPageError ? thread.fetchNextPage() : thread.refetch())}>Retry</button>
        </div>
      )}
      {!thread.isError && comments.length === 0 && (
        <div className="text-center py-8 text-[var(--color-subtle-foreground)] text-sm flex flex-col items-center gap-2">
          <MessageCircle className="w-6 h-6" />
          No comments yet. Be the first!
        </div>
      )}
      <div className="space-y-3">
        {comments.map((comment) => {
          const parentComment = comment.parentId ? byId.get(comment.parentId) : undefined;
          const name = authorName(comment);
          return (
            <div key={comment.id} className="flex gap-3">
              <Avatar className="w-9 h-9 flex-shrink-0">
                <AvatarImage src={comment.author?.avatar || undefined} alt={name} />
                <AvatarFallback>{name.replace(/^@/, "").charAt(0).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="min-w-0 max-w-full break-words font-medium text-sm text-muted-foreground">{name}</span>
                  <time dateTime={comment.createdAt} className="text-xs text-[var(--color-subtle-foreground)]">
                    {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })}
                  </time>
                </div>
                {comment.parentId && (
                  <p className="break-words text-xs text-[var(--color-subtle-foreground)]">
                    {parentComment ? `Reply to ${authorName(parentComment)}` : "Reply"}
                  </p>
                )}
                <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-wrap break-words">{comment.content}</p>
                {isAuthenticated && (
                  <button type="button" className="text-xs text-muted-foreground underline" disabled={send.isPending} onClick={() => selectParent(comment)}>
                    Reply
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {thread.hasNextPage && !thread.isFetchNextPageError && (
        <Button size="sm" disabled={thread.isFetching} onClick={() => void thread.fetchNextPage()}>
          {thread.isFetchingNextPage ? "Loading…" : "Load older comments"}
        </Button>
      )}
    </div>
  );
}
