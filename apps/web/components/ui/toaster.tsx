'use client';
import { useSyncExternalStore } from 'react';
import {createPortal} from 'react-dom';
import {motion, AnimatePresence} from 'framer-motion';

interface Toast {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'destructive' | 'success';
}

let toasts: Toast[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

const getSnapshot = () => toasts;
const getServerSnapshot = () => null;

function safeText(value: unknown, fallback = "Something went wrong"): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed && trimmed !== "[object Object]" ? trimmed : fallback;
  }
  if (value instanceof Error) return safeText(value.message, fallback);
  if (value && typeof value === "object") {
    const obj = value as { message?: unknown; error?: unknown };
    if (typeof obj.message === "string") return safeText(obj.message, fallback);
    if (obj.error !== undefined) return safeText(obj.error, fallback);
  }
  return fallback;
}

export function toast({
  title,
  description,
  variant = 'default',
}: {
  title: string;
  description?: string;
  variant?: 'default' | 'destructive' | 'success';
}) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const safeTitle = safeText(title, variant === 'destructive' ? 'Action failed' : 'Done');
  const safeDesc = description !== undefined ? safeText(description, '') || undefined : undefined;
  toasts = [...toasts, { id, title: safeTitle, description: safeDesc, variant }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 5000);
}

export function Toaster() {
  const items = useSyncExternalStore<Toast[] | null>(subscribe, getSnapshot, getServerSnapshot);
  if (!items) return null;

  return createPortal(
    <div role="status" aria-live="polite" className="fixed bottom-20 right-4 z-50 space-y-2 max-w-sm w-full">
      <AnimatePresence>
        {items.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, x: 50, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 50, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={cn(
              'p-4 rounded-xl shadow-lg border backdrop-blur-sm',
              toast.variant === 'destructive'
                ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/30 dark:border-red-800 dark:text-red-200'
                : toast.variant === 'success'
                ? 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/30 dark:border-green-800 dark:text-green-200'
                : 'bg-[var(--color-surface-overlay)] border-[var(--color-border)] text-[var(--color-foreground)]'
            )}
          >
            <p className="font-medium text-sm">{toast.title}</p>
            {toast.description && (
              <p className="text-sm opacity-80 mt-1">{toast.description}</p>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body
  );
}

function cn(...classes: (string | undefined | false)[]) {
  return classes.filter(Boolean).join(' ');
}
