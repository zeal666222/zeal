"use client";

import { useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, Brain } from "lucide-react";
import { ConfirmDialog } from "@zeal/ui";

interface SavedMemory {
  id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export function SavedMemoriesPanel() {
  const [memories, setMemories] = useState<SavedMemory[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newContent, setNewContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/memories", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load memories");
      const data = (await res.json()) as { memories?: SavedMemory[]; enabled?: boolean };
      setMemories(Array.isArray(data.memories) ? data.memories : []);
      setEnabled(data.enabled !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load memories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggleEnabled = async () => {
    const next = !enabled;
    setEnabled(next);
    const res = await fetch("/api/memories/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setEnabled(!next);
      setError("Could not update memory setting.");
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = newContent.trim();
    if (!content || content.length > 500 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.status === 409) {
        setError("That memory is already saved.");
        return;
      }
      if (!res.ok) throw new Error("Could not save memory");
      setNewContent("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save memory");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (mem: SavedMemory) => {
    const next = window.prompt("Edit saved memory (1–500 characters):", mem.content);
    if (next === null) return;
    const content = next.trim();
    if (!content || content.length > 500) {
      setError("Memory must be between 1 and 500 characters.");
      return;
    }
    const res = await fetch(`/api/memories/${encodeURIComponent(mem.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("Could not update memory.");
      return;
    }
    await load();
  };

  const handleDelete = async () => {
    if (!pendingDeleteId) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(pendingDeleteId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete memory");
      setMemories((prev) => prev.filter((m) => m.id !== pendingDeleteId));
    } catch {
      setError("Could not delete memory.");
    } finally {
      setDeleting(false);
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Brain className="w-5 h-5 text-[var(--color-primary)]" />
          <div>
            <h2 className="text-sm font-bold text-foreground">Saved Memories</h2>
            <p className="text-xs text-muted-foreground">
              {enabled
                ? "Enabled — saved memories are kept separate from consultant thread memory."
                : "Disabled — existing memories are preserved but will not be used."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleToggleEnabled()}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            enabled
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
              : "border-border bg-surface-raised text-muted-foreground"
          }`}
        >
          {enabled ? "Enabled" : "Disabled"}
        </button>
      </div>

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          maxLength={500}
          placeholder="Add a memory (1–500 characters)…"
          className="flex-1 min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-[var(--color-primary)]"
        />
        <button
          type="submit"
          disabled={!newContent.trim() || saving}
          className="px-4 py-2 rounded-xl bg-[var(--color-primary)] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          Add
        </button>
      </form>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
          <Loader2 size={14} className="animate-spin" /> Loading memories…
        </div>
      ) : memories.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">No saved memories yet.</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {memories.map((m) => (
            <li key={m.id} className="py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-foreground break-words">{m.content}</p>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Updated {new Date(m.updated_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleEdit(m)}
                  aria-label="Edit memory"
                  className="p-1.5 rounded-lg hover:bg-surface-raised text-muted-foreground hover:text-foreground"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(m.id)}
                  aria-label="Delete memory"
                  className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-400"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}
        title="Delete saved memory?"
        description="This will permanently remove this memory from your account."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDelete}
        loading={deleting}
      />
    </div>
  );
}
