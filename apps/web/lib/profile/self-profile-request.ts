type ProfileResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error?: string };

// The provider owns this scope. Only a pending request is shared.
export function createSelfProfileRequest(userId: string | null) {
  const pending = new Map<string, { controller: AbortController; result: Promise<ProfileResult<unknown>> }>();

  async function read(url: string, signal: AbortSignal): Promise<ProfileResult<unknown>> {
    const response = await fetch(url, {
      cache: "no-store", credentials: "include", signal,
    });
    signal.throwIfAborted();
    if (!response.ok) {
      const failure = { ok: false as const, status: response.status };
      if (!url.endsWith("?action=edit") || response.status === 401) return failure;
      const data = await response.json().catch(() => null) as { error?: unknown } | null;
      signal.throwIfAborted();
      return typeof data?.error === "string" ? { ...failure, error: data.error } : failure;
    }

    const data = await response.json() as { user?: { id?: string } };
    signal.throwIfAborted();
    if (data?.user?.id !== userId) throw new Error("Profile response identity mismatch");
    return { ok: true, status: response.status, data };
  }

  return {
    get<T>(action?: "edit"): Promise<ProfileResult<T>> {
      if (!userId) return Promise.resolve({ ok: false, status: 401 });
      const url = action === "edit" ? "/api/users/me/profile?action=edit" : "/api/users/me/profile";
      let request = pending.get(url);
      if (!request) {
        const controller = new AbortController();
        const result = read(url, controller.signal).finally(() => {
          if (pending.get(url)?.controller === controller) pending.delete(url);
        });
        request = { controller, result };
        pending.set(url, request);
      }
      return request.result as Promise<ProfileResult<T>>;
    },
    cancel() {
      for (const request of pending.values()) request.controller.abort();
      pending.clear();
    },
  };
}
