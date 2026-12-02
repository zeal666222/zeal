'use client';
import {useQuery, useMutation, useQueryClient} from '@tanstack/react-query';
import {motion} from 'framer-motion';
import {Badge, Button} from '@zeal/ui';
import { Clock, RefreshCw, Send, Video } from "lucide-react";
import {formatDistanceToNow} from 'date-fns';
import {useAdminStore} from '@/lib/admin/store/adminStore';
import {LoadingState} from '@/components/admin/shared/LoadingState';
import {EmptyState} from '@/components/admin/shared/EmptyState';
import {ErrorBoundary} from '@/components/admin/shared/ErrorBoundary';
import {toast} from '@/components/ui/toaster';

function RecordingsContent() {
 const { profile } = useAdminStore();
 const queryClient = useQueryClient();
 const isSuper = profile?.role === 'SUPER_ADMIN';

 const { data, isLoading, error, refetch } = useQuery({
 queryKey: ['admin', 'recordings'],
 queryFn: async () => {
 const url = isSuper ? '/api/admin/recordings' : '/api/admin/recordings?self=true';
 const res = await fetch(url);
 if (!res.ok) throw new Error('Failed to fetch recordings');
 return res.json();
 },
 refetchInterval: 60000,
 });

 const sendRecording = useMutation({
 mutationFn: async (id: string) => {
 const res = await fetch(`/api/admin/recordings/${id}/send`, { method: 'POST' });
 const body = await res.json().catch(() => ({}));
 if (!res.ok) throw new Error(body?.error || `Could not send the recording (${res.status})`);
 return body;
 },
 onSuccess: (data) => {
 queryClient.invalidateQueries({ queryKey: ['admin', 'recordings'] });
 const sentCount = Number(data?.sent ?? 0);
 const failed = Math.max(0, Number(data?.attempted ?? sentCount) - sentCount);
 toast({
 title: `Mail provider accepted ${sentCount} recording email${sentCount === 1 ? '' : 's'}`,
 description: failed > 0 ? `${failed} email${failed === 1 ? '' : 's'} failed to send.` : undefined,
 variant: failed > 0 ? 'destructive' : 'success',
 });
 },
 onError: (err: Error) => toast({ title: 'Recording not sent', description: err.message, variant: 'destructive' }),
 });

 if (isLoading) return <LoadingState />;
 if (error) {
 return (
 <div className="glass-card-3d p-6 text-center text-red-500">
 <p>Failed to load recordings: {(error as Error).message}</p>
 <button onClick={() => refetch()} className="mt-2 text-[var(--color-primary)] hover:underline">Retry</button>
 </div>
 );
 }

 const recordings = data?.items || [];
 if (recordings.length === 0) {
 return <EmptyState icon={Video} title="No Recordings" description="Recordings will appear here after calls." />;
 }

 return (
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
 {recordings.map((r: { id: string; recordingUrl?: string | null; recordingReady?: boolean; durationSeconds?: number; createdAt: string; consultant?: { user?: { name?: string | null } | null } | null }) => (
 <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card-3d hover:shadow-xl transition-all">
 <div className="flex items-start justify-between">
 <div className="flex items-center gap-2">
 <div className="p-2 rounded-full bg-[var(--color-primary)]/20"><Video className="w-4 h-4 text-[var(--color-primary)]" /></div>
 <div>
 <p className="font-medium text-muted-foreground text-sm truncate max-w-[120px]">{r.consultant?.user?.name || 'Unknown'}</p>
 <p className="text-xs text-[var(--color-subtle-foreground)] dark:text-gray-400">{r.durationSeconds ? `${Math.floor(r.durationSeconds / 60)}m ${r.durationSeconds % 60}s` : 'N/A'}</p>
 </div>
 </div>
 <Badge variant={r.recordingReady ? 'success' : 'warning'} className="text-[10px]">{r.recordingReady ? 'Ready' : 'Processing'}</Badge>
 </div>
 <div className="mt-2 flex items-center justify-between text-xs text-[var(--color-subtle-foreground)] dark:text-gray-400">
 <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</span>
 </div>
 <div className="mt-3 flex gap-2">
 {r.recordingReady && r.recordingUrl && (
 <Button variant="primary" size="sm" className="flex-1 text-xs py-1 btn-luxury" onClick={() => r.recordingUrl && window.open(r.recordingUrl, "_blank")}>
 <Video className="w-3 h-3 mr-1" /> Play
 </Button>
 )}
 <Button variant="secondary" size="sm" className="flex-1 text-xs py-1 glass" onClick={() => sendRecording.mutate(r.id)} disabled={sendRecording.isPending || !r.recordingReady}>
 <Send className="w-3 h-3 mr-1" /> Send
 </Button>
 </div>
 </motion.div>
 ))}
 </div>
 );
}

export default function RecordingsPage() {
 const queryClient = useQueryClient();
 return (
 <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
 <div className="flex items-center justify-between mb-4">
 <h1 className="text-xl sm:text-2xl font-bold text-muted-foreground flex items-center gap-2">
 <Video className="w-5 h-5 text-[var(--color-primary)]" /> Recordings
 <span className="text-xs text-[var(--color-subtle-foreground)]">Auto‑delete after 12h</span>
 </h1>
 <button
 onClick={() => queryClient.invalidateQueries({ queryKey: ['admin', 'recordings'] })}
 title="Refetch recordings"
 className="p-2 rounded-full hover:bg-[var(--color-surface-sunken)] dark:hover:bg-gray-800 transition-colors"
 >
 <RefreshCw className="w-5 h-5 text-[var(--color-subtle-foreground)]" />
 </button>
 </div>
 <ErrorBoundary>
 <RecordingsContent />
 </ErrorBoundary>
 </motion.div>
 );
}
