"use client";
import {useState, useCallback, useEffect} from "react";
import Link from "next/link";
import Image from "next/image";
import { Flag, Heart, MessageCircle, Share2 } from "lucide-react";
import {formatDistanceToNow} from "date-fns";
import {motion} from "framer-motion";
import {Avatar, AvatarImage, AvatarFallback} from "@zeal/ui";
import {useAuthGuard} from "@/hooks/useAuthGuard";

export interface PostCardData {
 id: string;
 content: string;
 imageUrl?: string | null;
 author: { id?: string; username?: string; name?: string | null; avatar?: string | null } | null;
 cheerCount: number;
 isCheered?: boolean;
 commentCount: number;
 shareCount: number;
 createdAt: string;
}

interface PostCardProps { post: PostCardData; }


function ReportMenu({ postId }: { postId: string }) {
 const [open, setOpen] = useState(false);
 const [done, setDone] = useState(false);
 const submit = async (reason: string) => {
 try {
 await fetch("/api/posts/" + postId + "/report", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ reason }),
 });
 setDone(true);
 setTimeout(() => setDone(false), 2000);
 } catch { /* ignore */ }
 setOpen(false);
 };
 return (
 <div className="relative">
 <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-sm text-[var(--color-subtle-foreground)] hover:text-[var(--color-primary)]" aria-label="More actions">
 <Flag className="w-5 h-5" />
 </button>
 {open && (
 <div className="absolute bottom-full right-0 mb-2 w-44 rounded-xl bg-surface border border-border shadow-xl overflow-hidden z-10">
 {["spam", "harassment", "inappropriate", "other"].map((r) => (
 <button key={r} onClick={() => submit(r)} className="block w-full text-left px-3 py-2 text-sm hover:bg-[var(--color-surface-sunken)] dark:hover:bg-gray-800 capitalize">{r}</button>
 ))}
 </div>
 )}
 {done && <span className="text-xs text-green-600 absolute -bottom-5 right-0">Reported</span>}
 </div>
 );
}
export function PostCard({ post }: PostCardProps) {
 const { guard } = useAuthGuard();
 const [cheered, setCheered] = useState(post.isCheered ?? false);
 const [cheers, setCheers] = useState(post.cheerCount);
 const [cheering, setCheering] = useState(false);

 useEffect(() => {
 setCheered(post.isCheered ?? false);
 setCheers(post.cheerCount);
 }, [post.isCheered, post.cheerCount]);

 const handleCheer = useCallback(() => {
 guard(async () => {
 if (cheering) return;
 setCheering(true);
 try {
 const res = await fetch("/api/posts/" + post.id + "/cheer", {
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
 setCheers(data.cheers);
 setCheered(data.cheered);
 } finally {
 setCheering(false);
 }
 });
 }, [post.id, cheering, guard]);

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
 <button onClick={handleCheer} disabled={cheering} className={"flex items-center gap-1 text-sm transition-colors disabled:opacity-50 " + (cheered ? "text-red-500" : "text-[var(--color-subtle-foreground)] hover:text-[var(--color-primary)]")}>
 <Heart className={"w-5 h-5 " + (cheered ? "fill-red-500" : "")} />
 <span>{cheers}</span>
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
 </motion.article>
 );
}

