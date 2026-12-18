"use client";
import {useCallback, useEffect} from "react";
import {useInfiniteQuery, useQueryClient, type InfiniteData} from "@tanstack/react-query";
import {useChannel, type BroadcastChange} from "@zeal/realtime";
import {useAuth} from "@/components/providers/SupabaseAuthProvider";
import {useInView} from "react-intersection-observer";
import { Loader2, Newspaper } from "lucide-react";
import {PostCard, type PostCardData} from "./PostCard";
import {EmptyState} from "@/components/shared/EmptyState";

interface FeedPage {
 posts: PostCardData[];
 nextCursor?: string;
 nextCursorId?: string;
}

const PAGE_SIZE = 10;
type FeedCursor = { createdAt: string; id: string } | undefined;

export function Feed() {
 const { user } = useAuth();
 return <FeedForViewer key={user?.id ?? "guest"} viewerId={user?.id} />;
}

function FeedForViewer({ viewerId }: { viewerId?: string }) {
 const qc = useQueryClient();
 const key = ["feed", viewerId] as const;
 const { ref: loadMoreRef, inView } = useInView({ rootMargin: "200px" });

 const query = useInfiniteQuery<
 FeedPage,
 Error,
 InfiniteData<FeedPage, FeedCursor>,
 typeof key,
 FeedCursor
 >({
 queryKey: key,
 initialPageParam: undefined,
 queryFn: async ({ pageParam, signal }) => {
 const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
 if (pageParam) {
 params.set("cursor", pageParam.createdAt);
 params.set("cursorId", pageParam.id);
 }
 const res = await fetch(`/api/posts/feed?${params}`, { signal, cache: "no-store" });
 if (!res.ok) throw new Error("Failed to fetch feed");
 return res.json() as Promise<FeedPage>;
 },
 getNextPageParam: (last) => last.nextCursor && last.nextCursorId
   ? { createdAt: last.nextCursor, id: last.nextCursorId }
   : undefined,
 staleTime: 30_000,
 refetchOnWindowFocus: "always",
 });

 useChannel<BroadcastChange<Partial<PostCardData>>>({
 channel: "feed:posts",
 event: "*",
 onMessage: useCallback(() => {
 void qc.invalidateQueries({ queryKey: ["feed", viewerId] });
 }, [qc, viewerId]),
 });

 const { fetchNextPage, hasNextPage, isFetching } = query;
 useEffect(() => {
 if (inView && hasNextPage && !isFetching) {
 void fetchNextPage();
 }
 }, [inView, hasNextPage, isFetching, fetchNextPage]);

 if (query.status === "pending") {
 return (
 <div className="space-y-4" aria-busy="true" aria-live="polite">
 {[1, 2, 3].map((i) => (
 <div key={i} className="bg-surface rounded-2xl border border-border p-4 animate-pulse">
 <div className="flex items-center gap-3">
 <div className="w-10 h-10 rounded-full bg-[var(--color-primary-muted)] " />
 <div className="flex-1 space-y-2">
 <div className="h-4 bg-[var(--color-primary-muted)] rounded w-24" />
 <div className="h-3 bg-[var(--color-primary-muted)] rounded w-16" />
 </div>
 </div>
 <div className="mt-3 h-4 bg-[var(--color-primary-muted)] rounded w-full" />
 </div>
 ))}
 </div>
 );
 }

 if (query.status === "error") {
 return (
 <div className="text-center py-12 text-red-500" role="alert">
 Failed to load feed.
 <button onClick={() => void query.refetch()} className="text-[var(--color-primary)] underline ml-1">
 Retry
 </button>
 </div>
 );
 }

 const posts = query.data?.pages.flatMap((p) => p.posts) ?? [];

 if (posts.length === 0) {
 return (
 <EmptyState
 icon={Newspaper}
 title="No posts yet"
 description="Follow consultants to see their updates here."
 />
 );
 }

 return (
 <div className="space-y-4">
 {posts.map((post) => (
 <PostCard
 key={post.id}
 post={post}
 onCheer={(state) => {
 qc.setQueryData<InfiniteData<FeedPage, FeedCursor>>(key, (old) => old && ({
 ...old,
 pages: old.pages.map((page) => ({
 ...page,
 posts: page.posts.map((item) => item.id === post.id ? { ...item, ...state } : item),
 })),
 }));
 }}
 />
 ))}
 <div ref={loadMoreRef} className="h-12 flex justify-center items-center">
 {query.isFetchingNextPage && (
 <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" aria-label="Loading more" />
 )}
 </div>
 </div>
 );
}

