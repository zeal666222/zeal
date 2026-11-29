type ProfileResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number };

// The provider owns this scope. Only a pending request is shared.
export function createSelfProfileRequest(userId: string | null) {
  let pending: { controller: AbortController; result: Promise<ProfileResult<unknown>> } | undefined;

  async function read(signal: AbortSignal): Promise<ProfileResult<unknown>> {
    const response = await fetch("/api/users/me/profile", {
      cache: "no-store", credentials: "include", signal,
    });
    signal.throwIfAborted();
    if (!response.ok) return { ok: false, status: response.status };

    const data = await response.json() as { user?: { id?: string } };
    signal.throwIfAborted();
    if (data?.user?.id !== userId) throw new Error("Profile response identity mismatch");
    return { ok: true, status: response.status, data };
  }

  return {
    get<T>(): Promise<ProfileResult<T>> {
      if (!userId) return Promise.resolve({ ok: false, status: 401 });
      if (!pending) {
        const controller = new AbortController();
        const result = read(controller.signal).finally(() => {
          if (pending?.controller === controller) pending = undefined;
        });
        pending = { controller, result };
      }
      return pending.result as Promise<ProfileResult<T>>;
    },
    cancel() {
      pending?.controller.abort();
      pending = undefined;
    },
  };
}
