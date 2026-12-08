"use server";
// ═══════════════════════════════════════════════════════════════════════════════
// Profile & Post Server Actions
// ═══════════════════════════════════════════════════════════════════════════════
// Returns structured error state. Never throws to the client.
// Used with `useActionState` for progressive enhancement.
// ═══════════════════════════════════════════════════════════════════════════════

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient, createServerClientFromCookies } from "@zeal/database/server";

async function getSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(toSet) {
          try {
            toSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch { /* RSC context */ }
        },
      },
    },
  );
}

// ─── Profile update ──────────────────────────────────────────────────────────
const ProfileSchema = z.object({
  name:     z.string().trim().min(1).max(80).optional(),
  username: z.string().trim().toLowerCase().min(3).max(30)
              .regex(/^[a-z0-9_]+$/, "Only letters, numbers, and underscores").optional(),
  bio:      z.string().max(500).optional(),
  website:  z.string().max(200).refine(
    (value) => value === "" || /^https?:\/\//i.test(value),
    "Please enter a valid website URL.",
  ).optional(),
  location: z.string().max(100).optional(),
  avatar:   z.string().max(500).optional(),
});
const editableProfileColumns = "id, name, username, bio, website, location, avatar";

export type ProfileActionState =
  | { ok: true; user: Record<string, unknown> }
  | { ok: false; code: string; error: string; databaseCode?: string };

export async function updateProfileAction(
  _prev: ProfileActionState | null,
  formData: FormData,
): Promise<ProfileActionState> {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : undefined;
  };
  const raw = {
    name:     read("name"),
    username: read("username"),
    bio:      read("bio"),
    website:  read("website"),
    location: read("location"),
    avatar:   read("avatar"),
  };

  const parsed = ProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: "UNAUTHORIZED", error: "Please sign in." };

  const { data, error } = await supabase.rpc("update_profile", {
    p_name:     parsed.data.name ?? null,
    p_username: parsed.data.username ?? null,
    p_bio:      parsed.data.bio ?? null,
    p_website:  parsed.data.website ?? null,
    p_location: parsed.data.location ?? null,
    p_avatar:   parsed.data.avatar ?? null,
  });

  const result = data as { success?: boolean; error?: string; message?: string; user?: unknown } | null;
  const missingProfileRpc = error?.code === "PGRST202" || (
    error?.code === "42883" && /^function (?:public\.)?update_profile\(.*\) does not exist$/i.test(error.message)
  );
  // Older schemas use a text User ID. Their RPC compares it to auth.uid() as a UUID.
  const mismatchMessage = error?.code === "42883" ? error.message
    : !error && result?.success === false && (result.error === "INTERNAL" || result.error === "VALIDATION")
      ? result.message : undefined;
  const idTypeMismatch = /^operator does not exist: (?:text|character varying) (?:=|<>) uuid$/i.test(
    mismatchMessage ?? "",
  );
  const permissionDenied = /permission denied for table ["']?User["']?/i.test(
    error?.message ?? mismatchMessage ?? "",
  );
  if (missingProfileRpc || idTypeMismatch || permissionDenied) {
    const patch: Record<string, string> = {};
    for (const key of ["name", "username", "bio", "website", "location", "avatar"] as const) {
      const value = parsed.data[key];
      if (value !== undefined) patch[key] = value;
    }
    // Some deployed databases have an older update_profile SECURITY DEFINER
    // function whose owner lacks User-table privileges. The server admin
    // client is the safe compatibility path: the row is still constrained to
    // the authenticated user's id above and only profile columns are patched.
    const profileWriter = permissionDenied ? createAdminClient() : supabase;
    const { data: updatedUser, error: updateError } = await profileWriter
      .from("User")
      .update({ ...patch, updatedAt: new Date().toISOString() })
      .eq("id", user.id)
      .select(editableProfileColumns)
      .single();

    if (updateError) {
      console.error("[updateProfileAction] direct profile update failed:", updateError.code, updateError.message);
      if (updateError.code === "42501") {
        return { ok: false, code: "PROFILE_WRITE_DENIED", databaseCode: updateError.code, error: updateError.message };
      }
      if (updateError.code === "23505") {
        return { ok: false, code: "USERNAME_TAKEN", error: "That username is already taken. Try another." };
      }
      if (/username is reserved/i.test(updateError.message)) {
        return { ok: false, code: "USERNAME_RESERVED", error: "That username is reserved. Please choose a different one." };
      }
      return { ok: false, code: updateError.code || "PROFILE_WRITE_FAILED", error: updateError.message };
    }
    if (updatedUser?.id !== user.id) {
      return { ok: false, code: "PROFILE_READ_BACK_FAILED", error: "The profile update could not be verified." };
    }

    revalidatePath("/profile");
    return { ok: true, user: updatedUser as Record<string, unknown> };
  }

  if (error?.code === "23505") {
    return { ok: false, code: "USERNAME_TAKEN", error: "That username is already taken. Try another." };
  }
  if (/username is reserved/i.test(error?.message ?? result?.message ?? "")) {
    return { ok: false, code: "USERNAME_RESERVED", error: "That username is reserved. Please choose a different one." };
  }
  if (error) {
    console.error("[updateProfileAction] update_profile failed:", error.code, error.message);
    return { ok: false, code: error.code || "PROFILE_WRITE_FAILED", error: error.message };
  }
  if (result?.success !== true || !result.user) {
    const code = result?.error ?? "UNKNOWN";
    if (code === "VALIDATION" && result?.message) {
      return { ok: false, code, error: result.message };
    }
    const messages: Record<string, string> = {
      USERNAME_TAKEN:         "That username is already taken. Try another.",
      USERNAME_RESERVED:      "That username is reserved. Please choose a different one.",
      INVALID_USERNAME_FORMAT:"Usernames can only contain letters, numbers, and underscores.",
      INVALID_NAME:           "Name must be 1–80 characters.",
      BIO_TOO_LONG:           "Bio must be under 500 characters.",
      WEBSITE_INVALID:        "Please enter a valid website URL.",
      LOCATION_TOO_LONG:      "Location must be under 100 characters.",
      NOT_AUTHENTICATED:      "Your session has expired. Please sign in again.",
      USER_NOT_FOUND:         "We couldn't find your profile. Please sign in again.",
    };
    return {
      ok: false,
      code,
      error: messages[code] ?? result?.message ?? "We couldn't save your changes. Please try again.",
    };
  }

  let { data: updatedUser, error: readError } = await supabase
    .from("User")
    .select(editableProfileColumns)
    .eq("id", user.id)
    .single();

  // A correctly configured SECURITY DEFINER RPC can write successfully while
  // an older deployed RLS policy still blocks the authenticated read-back.
  // Verify the same row through the server-only admin client rather than
  // reporting a false failure after the database has committed the change.
  if (readError && /permission denied for table ["']?User["']?/i.test(readError.message)) {
    ({ data: updatedUser, error: readError } = await createAdminClient()
      .from("User")
      .select(editableProfileColumns)
      .eq("id", user.id)
      .single());
  }

  revalidatePath("/profile");
  if (readError || updatedUser?.id !== user.id) {
    if (readError) console.error("[updateProfileAction] profile read-back failed:", readError.code, readError.message);
    return {
      ok: false,
      code: "PROFILE_READ_BACK_FAILED",
      databaseCode: readError?.code,
      error: readError
        ? `Your changes were saved, but the profile could not be reloaded. ${readError.message}`
        : "Your changes were saved, but the updated profile could not be reloaded.",
    };
  }
  return { ok: true, user: updatedUser as Record<string, unknown> };
}

// ─── Create post ─────────────────────────────────────────────────────────────
const PostSchema = z.object({
  content:   z.string().trim().max(2200),
  mediaUrls: z.array(z.string().max(500)).max(10).optional(),
  locationTag: z.string().trim().max(100).optional(),
}).refine((post) => post.content || post.mediaUrls?.length, "Add a caption or photo");

export type PostActionState =
  | { ok: true; post: Record<string, unknown>; remaining: number }
  | { ok: false; code: string; error: string; limit?: number; current?: number };

export async function createPostAction(
  _prev: PostActionState | null,
  formData: FormData,
): Promise<PostActionState> {
  const requestId = z.string().uuid().safeParse(formData.get("publishRequestId"));
  if (!requestId.success) return { ok: false, code: "VALIDATION", error: "Invalid publish request." };

  const mediaInput = formData.get("mediaUrls");
  let mediaUrls: unknown;
  try {
    mediaUrls = mediaInput ? JSON.parse(String(mediaInput)) : undefined;
  } catch {
    return { ok: false, code: "VALIDATION", error: "Invalid post images." };
  }
  const raw = {
    content:     String(formData.get("content") ?? "").trim(),
    mediaUrls,
    locationTag: (formData.get("locationTag") as string | null) || undefined,
  };

  const parsed = PostSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Invalid post",
    };
  }

  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: "UNAUTHORIZED", error: "Please sign in." };

  // The request UUID is the post's primary key. Identical requests compete for
  // the same row, even when the original response never reaches the browser.
  const columns = "id, content, mediaUrls, cheerCount, commentCount, createdAt";
  const findPublished = () => supabase.from("Post").select(columns)
    .eq("id", requestId.data).eq("authorId", user.id).maybeSingle();
  const published = (post: Record<string, unknown>, remaining: number): PostActionState => {
    revalidatePath("/profile");
    revalidatePath("/");
    return { ok: true, post, remaining };
  };
  const existing = await findPublished();
  if (existing.error) return { ok: false, code: "INTERNAL", error: "Could not check whether this post was published. Please try again." };

  const { data: canData } = await supabase.rpc("can_create_post");
  const can = canData as { canPost?: boolean; limit?: number; current?: number; remaining?: number } | null;
  if (existing.data) return published(existing.data, can?.remaining ?? 0);

  if (can && can.canPost === false) {
    const retry = await findPublished();
    if (retry.data) return published(retry.data, can.remaining ?? 0);
    return {
      ok: false,
      code: "POST_LIMIT_REACHED",
      error: `You've reached your post limit (${can.limit}). Delete a post to create a new one.`,
      limit: can.limit,
      current: can.current,
    };
  }

  const { data, error } = await supabase
    .from("Post")
    .insert({
      id: requestId.data,
      authorId: user.id,
      content: parsed.data.content,
      mediaUrls: parsed.data.mediaUrls ?? [],
      locationTag: parsed.data.locationTag || null,
      mediaType: parsed.data.mediaUrls?.length
        ? (parsed.data.mediaUrls.length > 1 ? "carousel" : "image")
        : "text",
    })
    .select(columns)
    .single();

  if (error) {
    const retry = await findPublished();
    if (retry.data) return published(retry.data, Math.max(0, (can?.remaining ?? 1) - 1));
    if (error.code === "ZP001") {
      return { ok: false, code: "POST_UPLOAD_EXPIRED", error: "The photo upload expired. Publish again to upload the photo from your draft." };
    }
    console.error("[createPostAction] insert failed:", error.code, error.message);
    if (error.code === "42501") {
      return {
        ok: false,
        code: "POST_WRITE_DENIED",
        error: "Your account could not publish this post. Check your post limit and try again.",
      };
    }
    return { ok: false, code: "INTERNAL", error: "Could not create post. Please try again." };
  }

  return published(data as Record<string, unknown>, Math.max(0, (can?.remaining ?? 1) - 1));
}

// ─── Delete post ─────────────────────────────────────────────────────────────
export type DeletePostState =
  | { ok: true }
  | { ok: false; code: string; error: string };

export async function deletePostAction(
  _prev: DeletePostState | null,
  formData: FormData,
): Promise<DeletePostState> {
  const postId = String(formData.get("postId") ?? "").trim();
  if (!postId) return { ok: false, code: "VALIDATION", error: "Missing post id" };

  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: "UNAUTHORIZED", error: "Please sign in." };

  const { data, error } = await supabase.rpc("delete_post", { p_post_id: postId });
  if (error) return { ok: false, code: "INTERNAL", error: "Could not delete post." };

  const result = data as { success?: boolean; error?: string } | null;
  if (!result || result.success === false) {
    return { ok: false, code: result?.error ?? "UNKNOWN", error: "Could not delete post." };
  }

  revalidatePath("/profile");
  revalidatePath("/");
  return { ok: true };
}

// ─── Legacy exports (preserved) ──────────────────────────────────────────────
export async function getProfileData() {
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const [profileRes, txRes] = await Promise.all([
    supabase.from("User").select("*").eq("id", user.id).single(),
    supabase
      .from("Transaction")
      .select(`
        id, type, amount, balance, description, "createdAt",
        wallet:Wallet!Transaction_walletId_fkey!inner("userId")
      `)
      .eq("wallet.userId", user.id)
      .order("createdAt", { ascending: false })
      .limit(10),
  ]);

  return {
    email: user.email,
    profile: profileRes.data,
    transactions: txRes.data ?? [],
  };
}

export async function updateProfileName(formData: FormData) {
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName || fullName.length > 80) {
    return { success: false, error: "Name must be 1–80 characters" };
  }

  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized" };

  const { error } = await supabase
    .from("User")
    .update({ name: fullName })
    .eq("id", user.id);

  if (error) return { success: false, error: error.message };

  revalidatePath("/profile");
  return { success: true, message: "Name updated." };
}
