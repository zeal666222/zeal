import type { ReactNode } from "react";

export default function PublicProfileLayout({ children }: { children: ReactNode }) {
  // Fill the first viewport after the top bar and the shared main bottom padding.
  return <div className="min-h-[calc(100dvh-12rem)]">{children}</div>;
}
