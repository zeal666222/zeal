export default function Loading() {
  return (
    <div className="min-h-screen-app bg-background pb-24">
      <div className="h-44 sm:h-52 w-full bg-surface-raised animate-pulse" />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 -mt-12 space-y-4">
        <div className="h-24 w-24 rounded-full bg-surface-raised border-4 border-background animate-pulse" />
        <div className="h-6 w-48 rounded-lg bg-surface-raised animate-pulse" />
        <div className="h-4 w-64 rounded-lg bg-surface-raised animate-pulse" />
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 pt-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-surface-raised animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
