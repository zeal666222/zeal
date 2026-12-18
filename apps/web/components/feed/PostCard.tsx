"use client";
import {useCallback} from "react";
import Link from "next/link";
import Image from "next/image";
import { Heart, MessageCircle, Share2 } from "lucide-react";
import {formatDistanceToNow} from "date-fns";
import {motion} from "framer-motion";
import {Avatar, AvatarImage, AvatarFallback} from "@zeal/ui";
import {usePostCheer} from "@/hooks/usePostCheer";
import {useQueryClient} from "@tanstack/react-query";
import {ReportMenu} from "./ReportMenu";

export interface PostCardData {
 id: string;
 content: string;
 imageUrl?: string | null;
 author: { id?: string; username?: string; name?: string | null; avatar?: string | null } | null;
 cheerCount: number;
 cheered: boolean;
 commentCount: number;
 shareCount: number;
 createdAt: string;
}

interface PostCardProps {
 post: PostCardData;
 onCheer: (state: Pick<PostCardData, "cheered" | "cheerCount">) => void;
}


export function PostCard({ post, onCheer }: PostCardProps) {
 const queryClient = useQueryClient();
 const cheer = usePostCheer(post.id, post, onCheer, () => Promise.all([
 queryClient.invalidateQueries({ queryKey: ["feed"] }),
 queryClient.invalidateQueries({ queryKey: ["post", post.id] }),
 ]));

 const handleShare = useCallback(async () => {
 const url = typeof window !== "undefined" ? window.location.origin + "/post/" + post.id : "";
 try {
 if (navigator.share) await navigator.share({ url, title: "Check out this post on Zeal" });
 else await navigator.clipboard.writeText(url);
 } catch { /* user cancelled */ }
 }, [post.id]);

 return (
 <motion.article
 initial={{ opacity: 0, y: 10 }}
 animate={{ opacity: 1, y: 0 }}
 className="bg-surface rounded-2xl border border-border overflow-hidden shadow-sm hover:shadow-md transition-shadow"
 >
 <header className="flex items-center gap-3 p-4">
 <Avatar className="w-10 h-10">
 <AvatarImage src={post.author?.avatar || undefined} alt={post.author?.username ?? "user"} />
 <AvatarFallback>{(post.author?.username ?? "Z")[0]?.toUpperCase()}</AvatarFallback>
 </Avatar>
 <div className="min-w-0">
 <p className="font-medium text-muted-foreground truncate">@{post.author?.username ?? "user"}</p>
 <p className="text-xs text-[var(--color-subtle-foreground)] dark:text-gray-400">
 {formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}
 </p>
 </div>
 </header>
 {post.imageUrl && (
 <div className="relative w-full aspect-square">
 <Image src={post.imageUrl} alt="Post" fill sizes="(max-width: 768px) 100vw, 420px" className="object-cover" loading="lazy" />
 </div>
 )}
 <p className="p-4 text-muted-foreground whitespace-pre-wrap break-words">{post.content}</p>
 <footer className="flex items-center justify-around p-3 border-t border-border">
 <button onClick={cheer.toggle} disabled={cheer.pending} aria-pressed={cheer.cheered} aria-label={cheer.cheered ? "Remove cheer" : "Cheer"} className={"flex items-center gap-1 text-sm transition-colors " + (cheer.cheered ? "text-red-500" : "text-[var(--color-subtle-foreground)] hover:text-[var(--color-primary)]")}>
 <Heart className={"w-5 h-5 " + (cheer.cheered ? "fill-red-500" : "")} />
 <span>{cheer.cheerCount}</span>
 </button>
 <Link href={"/post/" + post.id} className="flex items-center gap-1 text-sm text-[var(--color-subtle-foreground)] hover:text-[var(--color-primary)]">
 <MessageCircle className="w-5 h-5" />
 <span>{post.commentCount}</span>
 </Link>
 <button onClick={handleShare} className="flex items-center gap-1 text-sm text-[var(--color-subtle-foreground)] hover:text-[var(--color-primary)]">
 <Share2 className="w-5 h-5" />
 <span>{post.shareCount}</span>
 </button>
 <ReportMenu postId={post.id} />
 </footer>
 {cheer.failed && <p role="alert" className="px-4 pb-3 text-sm text-red-500">Could not update your cheer. Please try again.</p>}
 </motion.article>
 );
}

