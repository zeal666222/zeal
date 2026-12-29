export function requestTiming() {
  const enabled = process.env.NODE_ENV === "development";
  const started = performance.now();
  const durations = new Map<string, number>();
  let pending = 0;
  let waitStarted = 0;
  let waiting = 0;

  return {
    async measure<T>(name: string, run: () => T): Promise<Awaited<T>> {
      if (!enabled) return await run();
      const start = performance.now();
      if (pending++ === 0) waitStarted = start;
      try {
        return await run();
      } finally {
        const end = performance.now();
        durations.set(name, (durations.get(name) ?? 0) + end - start);
        if (--pending === 0) waiting += end - waitStarted;
      }
    },
    response<T extends Response>(response: T): T {
      if (enabled) {
        const total = performance.now() - started;
        durations.set("application", total - waiting);
        durations.set("handler", total);
        response.headers.set("Server-Timing", [...durations]
          .map(([name, ms]) => `${name};dur=${ms.toFixed(2)}`).join(", "));
      }
      return response;
    },
  };
}
