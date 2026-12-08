import Link from "next/link";

export default function SuspendedConsultantPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-2xl font-bold">Consultant access suspended</h1>
      <p className="mt-3 text-muted-foreground">
        Contact Zeal support for help with your consultant account.
      </p>
      <Link href="/contact" className="mt-5 inline-block underline">
        Contact support
      </Link>
    </main>
  );
}
