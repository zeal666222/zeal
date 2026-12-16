import { consultantVisibilityHandler } from "@/lib/services/consultant-visibility";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Each Studio frontend keeps its existing check key.
export const GET = consultantVisibilityHandler("in_public_directory");
