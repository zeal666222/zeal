"use client";
import {useState, useCallback} from "react";
import {useQuery, useMutation, useQueryClient} from "@tanstack/react-query";
import {motion} from "framer-motion";
import { Loader2, MessageCircle, Send } from "lucide-react";
import {formatDistanceToNow} from "date-fns";
import {Avatar, AvatarImage, AvatarFallback, Button} from "@zeal/ui";
import {useAuthGuard} from "@/hooks/useAuthGuard";

interface Comment {
 id: string;
 content: string;
 createdAt: string;
 author: { id: string; username: string | null; name?: string | null; avatar?: string | null } | null;
 replies?: Comment[];
}

export function CommentThread({ postId }: { postId: string }) {
 const qc = useQueryClient();
 const [text, setText] = useState("");
 const { isAuthenticated, isLoading: authLoading, guard } = useAuthGuard();

 const { data, isLoading, error: loadError, refetch } = useQuery<{ comments: Comment[] }>({
 queryKey: ["comments", postId],
 queryFn: async () => {
 const res = await fetch("/api/posts/" + postId + "/comments");
 if (!res.ok) throw new Error(`Failed to load comments (${res.status})`);
 return res.json();
 },
 });

 const send = useMutation({
 mutationFn: async (content: string) => {
 const res = await fetch("/api/posts/" + postId + "/comments", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ content }),
 });
 const data = await res.json().catch(() => ({})) as { error?: string };
 if (!res.ok) throw new Error(data.error ?? `Failed to post comment (${res.status})`);
 return data;
 },
 onSuccess: () => {
 setText("");
 qc.invalidateQueries({ queryKey: ["comments", postId] });
 },
 });

 const handleSubmit = useCallback((e: React.FormEvent) => {
 e.preventDefault();
 if (!text.trim()) return;
 guard(() => { send.mutate(text.trim()); });
 }, [text, send, guard]);

 if (authLoading || isLoading) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" /></div>;
 if (loadError) {
 return (
 <div className="text-center py-6 text-sm text-rose-400">
 <p>Comments could not be loaded.</p>
 <Button variant="secondary" size="sm" className="mt-2" onClick={() => void refetch()}>
 Retry
 </Button>
 </div>
 );
 }
 const comments = data?.comments || [];

 return (
 <div className="space-y-4">
 {isAuthenticated ? (
 <form onSubmit={handleSubmit} className="flex gap-2">
 <input
 type="text"
 value={text}
 onChange={(e: React.ChangeEvent<HTMLInputElement>) => setText(e.target.value)}
 placeholder="Add a comment…"
 className="flex-1 px-4 py-3 rounded-xl bg-surface border border-border text-muted-foreground focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
 maxLength={1000}
 disabled={send.isPending}
 />
 <Button type="submit" variant="primary" disabled={!text.trim() || send.isPending}>
 {send.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
 </Button>
 </form>
 ) : (
 <div className="text-center py-4 px-6 rounded-xl bg-surface border border-border">
 <MessageCircle className="w-6 h-6 mx-auto mb-2 text-[var(--color-subtle-foreground)]" />
 <p className="text-sm text-muted-foreground mb-3">Log in to join the conversation</p>
 <Button variant="primary" size="sm" onClick={() => guard(() => {})}>
 Log in to comment
 </Button>
 </div>
 )}

 {send.error && (
 <p role="alert" className="text-sm text-rose-400">
 {send.error instanceof Error ? send.error.message : "Comment could not be posted."}
 </p>
 )}

 {comments.length === 0 ? (
 <div className="text-center py-8 text-[var(--color-subtle-foreground)] text-sm flex flex-col items-center gap-2">
 <MessageCircle className="w-6 h-6" />
 No comments yet. Be the first!
 </div>
 ) : (
 <div className="space-y-3">
 {comments.map((c, i) => (
 <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex gap-3">
 <Avatar className="w-9 h-9 flex-shrink-0">
 <AvatarImage src={c.author?.avatar || undefined} alt={c.author?.username ?? "user"} />
 <AvatarFallback>{(c.author?.username ?? "Z")[0]?.toUpperCase()}</AvatarFallback>
 </Avatar>
 <div className="flex-1 min-w-0">
 <div className="flex items-baseline gap-2">
 <span className="font-medium text-sm text-muted-foreground">@{c.author?.username ?? "user"}</span>
 <span className="text-xs text-[var(--color-subtle-foreground)]">{formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}</span>
 </div>
 <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-wrap break-words">{c.content}</p>
 </div>
 </motion.div>
 ))}
 </div>
 )}
 </div>
 );
}

