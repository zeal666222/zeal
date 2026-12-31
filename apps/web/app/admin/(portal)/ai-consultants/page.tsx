"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin AI Consultants — list · create · edit · deactivate
// ═══════════════════════════════════════════════════════════════════════════════
import { toast } from "@/components/ui/toaster";
import Image from "next/image";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Edit3, Loader2, Plus, Save, Search, Sparkles, Trash2, Wifi, X } from "lucide-react";
import { useChannel, channels, type BroadcastChange } from "@zeal/realtime";
import { ConfirmDialog } from "@zeal/ui";
import { getSeededAvatarThumbnail } from "@/lib/storage/seeded-avatar-thumbnails";

interface AiConsultant {
  id: string;
  name: string;
  username: string;
  avatar: string;
  category: string;
  bio: string;
  persona: string | null;
  systemPrompt: string | null;
  isPaid: boolean;
  perMinuteRate: number;
  rating: number;
  isActive: boolean;
  isFeatured: boolean;
  specialties: string[];
  languages: string[];
}

const EMPTY_FORM: Omit<AiConsultant, "id" | "username" | "rating"> = {
  name: "", avatar: "", category: "ASTROLOGER", bio: "",
  persona: null, systemPrompt: null, isPaid: false, perMinuteRate: 0,
  isActive: true, isFeatured: false, specialties: [], languages: ["English"],
};

export default function AdminAiConsultantsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deactivateId, setDeactivateId] = useState<string | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  const { data: items = [], error: fetchError, isLoading, refetch } = useQuery({
    queryKey: ["admin", "ai-consultants", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async ({ signal }): Promise<AiConsultant[]> => {
      const response = await fetch("/api/admin/ai-consultants", { cache: "no-store", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      return data.items ?? (Array.isArray(data) ? data : []);
    },
  });
  const loading = authLoading || isLoading;
  const error = fetchError?.message ?? null;
  // The public topic carries the card fields only — persona and systemPrompt are
  // never broadcast, because anon can read that channel. The admin list needs
  // the full row, so this refetches through the admin API instead of splicing
  // the broadcast record into state.
  useChannel<BroadcastChange>({
    channel: channels.consultantAiUpdates(),
    event: "*",
    onMessage: () => { void refetch(); },
  });

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const startEdit = (c: AiConsultant) => {
    setEditingId(c.id);
    setForm({
      name: c.name, avatar: c.avatar, category: c.category, bio: c.bio,
      persona: c.persona, systemPrompt: c.systemPrompt, isPaid: c.isPaid,
      perMinuteRate: c.perMinuteRate, isActive: c.isActive, isFeatured: c.isFeatured,
      specialties: c.specialties, languages: c.languages,
    });
    setShowForm(true);
  };

  const save = async () => {
    if (!form.name || !form.avatar || !form.bio) {
      toast({ title: "Name, avatar URL, and bio are required.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const url = editingId
        ? `/api/admin/ai-consultants/${editingId}`
        : `/api/admin/ai-consultants`;
      const method = editingId ? "PUT" : "POST";
      const payload = editingId
        ? { ...form, perMinuteRate: Number.isFinite(Number(form.perMinuteRate)) ? Math.max(0, Math.round(Number(form.perMinuteRate))) : 0 }
        : {
            ...form,
            perMinuteRate: Number.isFinite(Number(form.perMinuteRate)) ? Math.max(0, Math.round(Number(form.perMinuteRate))) : 0,
            systemPrompt: form.systemPrompt?.trim() || `You are ${form.name}, an expert ${form.category} consultant on Zeal. Speak with warmth, authority, and practical insight.`,
          };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const rawErr = (err as { error?: string | { message?: string } }).error;
        const msg = typeof rawErr === "string" ? rawErr : rawErr?.message || "Save failed";
        throw new Error(msg);
      }
      setShowForm(false);
      toast({
        title: editingId ? "AI consultant updated" : "AI consultant created",
        description: editingId
          ? "Changes are live for the next conversation."
          : "It is now bookable in the AI directory.",
        variant: "success",
      });
      setEditingId(null);
      setForm(EMPTY_FORM);
      await refetch();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Save failed", variant: "destructive" });
    } finally { setSaving(false); }
  };

  const deactivate = async (id: string) => {
    const target = items.find((c) => c.id === id);
    const permanent = target?.isActive === false;
    setDeactivating(true);
    try {
      const url = permanent
        ? `/api/admin/ai-consultants/${id}?permanent=1`
        : `/api/admin/ai-consultants/${id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const rawErr = (err as { error?: string | { message?: string } }).error;
        const msg = typeof rawErr === "string" ? rawErr : rawErr?.message || (permanent ? "Delete failed" : "Deactivate failed");
        throw new Error(msg);
      }
      toast({
        title: permanent ? "AI consultant permanently deleted" : "AI consultant deactivated",
        variant: "success",
      });
      await refetch();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed", variant: "destructive" });
    } finally { setDeactivating(false); }
  };

  const filtered = items.filter((c) =>
    !search ||
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-[var(--color-primary)]" /> AI Consultants
        </h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{items.length} profiles</span>
          <button onClick={startCreate}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white text-sm font-bold">
            <Plus size={14} /> Create New
          </button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input type="text" value={search} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
          placeholder="Search by name or category..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border bg-surface text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--color-primary)]" />
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : error ? (
        <div className="text-center py-12 text-rose-600 dark:text-rose-400">
          Failed to load: {error}
          <button onClick={() => void refetch()} className="ml-2 text-[var(--color-primary)] hover:underline">Retry</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className="glass-card-3d p-4">
              <div className="flex items-center gap-3">
                <Image
                  src={c.avatar ?? ""}
                  alt={c.name}
                  width={48}
                  height={48}
                  unoptimized={!getSeededAvatarThumbnail(c.avatar ?? "")}
                  className="w-12 h-12 rounded-full object-cover"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground truncate">{c.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{c.category.toLowerCase()}</p>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${
                  c.isActive ? "bg-green-500/20 text-green-600 dark:text-green-400" : "bg-slate-500/20 text-slate-600 dark:text-slate-400"
                }`}>{c.isActive ? "Active" : "Inactive"}</span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-yellow-600 dark:text-yellow-400">⭐ {c.rating.toFixed(1)}</span>
                <span className="text-[var(--color-primary)]">{c.isPaid ? `₹${c.perMinuteRate}/min` : "Free"}</span>
                {c.isFeatured && <span className="text-amber-600 dark:text-amber-400 text-[10px]">Featured</span>}
              </div>
              <div className="mt-3 flex gap-2">
                <button onClick={() => startEdit(c)}
                  className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg bg-surface-raised hover:bg-surface-overlay text-muted-foreground text-xs font-bold">
                  <Edit3 size={11} /> Edit
                </button>
                <button
                  onClick={() => setDeactivateId(c.id)}
                  title={c.isActive ? "Deactivate AI consultant" : "Delete AI consultant permanently"}
                  className="flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Create/Edit modal */}
      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowForm(false)}
            className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-surface border border-border rounded-3xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-black text-foreground">
                  {editingId ? "Edit AI Consultant" : "Create AI Consultant"}
                </h2>
                <button onClick={() => setShowForm(false)} className="p-2 rounded-lg hover:bg-surface-raised">
                  <X size={16} className="text-muted-foreground" />
                </button>
              </div>

              <div className="space-y-4">
                {(["name", "avatar", "category"] as const).map((field) => (
                  <div key={field}>
                    <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-1.5">
                      {field}
                    </label>
                    <input type="text" value={form[field] as string}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: e.target.value })}
                      className="w-full px-4 py-3 bg-surface-raised border border-border rounded-xl text-sm text-foreground outline-none focus:border-[var(--color-primary)]" />
                  </div>
                ))}

                <div>
                  <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-1.5">
                    Bio
                  </label>
                  <textarea value={form.bio} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setForm({ ...form, bio: e.target.value })}
                    rows={3} className="w-full px-4 py-3 bg-surface-raised border border-border rounded-xl text-sm text-foreground outline-none focus:border-[var(--color-primary)] resize-none" />
                </div>

                <div>
                  <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-1.5">
                    System Prompt
                  </label>
                  <textarea value={form.systemPrompt ?? ""} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setForm({ ...form, systemPrompt: e.target.value })}
                    rows={4} placeholder="Leave blank for default persona"
                    className="w-full px-4 py-3 bg-surface-raised border border-border rounded-xl text-xs text-foreground font-mono outline-none focus:border-[var(--color-primary)] resize-none" />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-1.5">
                      Rate (₹/min)
                    </label>
                    <input type="number" min={0} max={500} value={form.perMinuteRate}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, perMinuteRate: Number(e.target.value) })}
                      className="w-full px-4 py-3 bg-surface-raised border border-border rounded-xl text-sm text-foreground font-mono outline-none focus:border-[var(--color-primary)]" />
                  </div>
                  <div className="space-y-2 pt-6">
                    <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                      <input type="checkbox" checked={form.isPaid}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, isPaid: e.target.checked })}
                        className="rounded" />
                      Paid
                    </label>
                    <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                      <input type="checkbox" checked={form.isFeatured}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, isFeatured: e.target.checked })}
                        className="rounded" />
                      Featured
                    </label>
                  </div>
                </div>

                <button onClick={save} disabled={saving}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white font-black text-sm disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving ? <><Loader2 size={16} className="animate-spin" /> Saving…</> :
                   editingId ? <><Save size={16} /> Save Changes</> :
                   <><Plus size={16} /> Create AI Consultant</>}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {(() => {
        const target = items.find((c) => c.id === deactivateId);
        const permanent = target?.isActive === false;
        return (
          <ConfirmDialog
            open={deactivateId !== null}
            onOpenChange={(open) => { if (!open) setDeactivateId(null); }}
            title={permanent ? "Delete this AI consultant permanently?" : "Deactivate this AI consultant?"}
            description={
              permanent
                ? "This permanently removes the AI consultant profile and its shadow account. This cannot be undone."
                : "Conversation history is preserved. The consultant stops appearing in new sessions."
            }
            confirmLabel={permanent ? "Delete permanently" : "Deactivate"}
            destructive
            loading={deactivating}
            onConfirm={async () => {
              if (deactivateId) await deactivate(deactivateId);
              setDeactivateId(null);
            }}
          />
        );
      })()}
    </div>
  );
}
