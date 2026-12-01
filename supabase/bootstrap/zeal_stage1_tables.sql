-- ZEAL development replica: stage 1, tables only.

-- Run ONLY in the empty, separate zeal-dev project SQL Editor.

-- Not a full production dump. No user data, app RPCs, or app policies.

BEGIN;

SET LOCAL search_path = public, extensions, pg_catalog;

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')) THEN
    RAISE EXCEPTION 'Expected an empty public schema; stop and check the target project';
  END IF;
END
$guard$;

CREATE TYPE public."AppRole" AS ENUM ('USER','CLIENT_ADMIN','SUPPORT','ADMIN','SUPER_ADMIN','VIEWER','AI');

CREATE FUNCTION public.immutable_array_to_string(p_array text[], p_separator text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog
AS $fn$ SELECT pg_catalog.array_to_string(p_array, p_separator); $fn$;

REVOKE ALL ON FUNCTION public.immutable_array_to_string(text[],text) FROM PUBLIC, anon, authenticated;

CREATE SEQUENCE public._zeal_diag_id_seq AS integer;

CREATE TABLE public."User" (
  "id" uuid NOT NULL,
  "email" text NOT NULL UNIQUE,
  "full_name" text,
  "avatar_url" text,
  "role" public."AppRole" DEFAULT 'USER'::"AppRole",
  "sparks" integer DEFAULT 100,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "date_of_birth" date,
  "gender" text,
  "zodiac_sign" text,
  "onboarding_completed" boolean DEFAULT false,
  "cover_url" text,
  "is_ai" boolean DEFAULT false,
  "system_prompt" text,
  "is_online" boolean DEFAULT false,
  "username" text UNIQUE,
  "isVerified" boolean DEFAULT false,
  "name" text,
  "sparkScore" bigint DEFAULT 0,
  "lastSeenAt" timestamp with time zone,
  "avatar" text,
  "authProvider" text NOT NULL DEFAULT 'email'::text,
  "bio" text CHECK (bio IS NULL OR length(bio) <= 500),
  "website" text,
  "location" text,
  "post_count" integer NOT NULL DEFAULT 0 CHECK (post_count >= 0),
  "profile_completeness" integer NOT NULL DEFAULT 0 CHECK (profile_completeness >= 0 AND profile_completeness <= 100),
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."ai_services" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "title" text NOT NULL,
  "description" text NOT NULL,
  "icon_name" text NOT NULL,
  "href" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "ai_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."ai_profiles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "specialty" text NOT NULL,
  "avatar_url" text,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "ai_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Post" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "authorId" uuid,
  "content" text NOT NULL,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "mediaUrls" text[] DEFAULT '{}'::text[],
  "cheerCount" integer DEFAULT 0,
  "commentCount" integer DEFAULT 0,
  "shareCount" integer DEFAULT 0,
  "isPinned" boolean DEFAULT false,
  "isFlagged" boolean DEFAULT false,
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "isArchived" boolean NOT NULL DEFAULT false,
  "mediaType" text DEFAULT 'image'::text CHECK ("mediaType" = ANY (ARRAY['image'::text, 'carousel'::text, 'text'::text])),
  "locationTag" text,
  "deletedAt" timestamp with time zone,
  "media" text,
  CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."wallet_ledger" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "amount" numeric NOT NULL,
  "transaction_type" text CHECK (transaction_type = ANY (ARRAY['CREDIT'::text, 'DEBIT'::text, 'HOLD'::text, 'REFUND'::text])),
  "gateway" text DEFAULT 'INSTAMOJO'::text,
  "reference_id" text,
  "status" text DEFAULT 'COMPLETED'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "wallet_ledger_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AdminAuditLog" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "table_name" text NOT NULL,
  "record_id" uuid,
  "action" text NOT NULL DEFAULT 'UPDATE'::text,
  "old_data" jsonb,
  "new_data" jsonb,
  "changed_by" uuid,
  "createdAt" timestamp with time zone DEFAULT now(),
  "userId" text,
  "email" text,
  "targetType" text,
  "targetId" text,
  "metadata" jsonb,
  "ip" text,
  "userAgent" text,
  "success" boolean DEFAULT true,
  "action_name" text,
  "actor_id" uuid,
  "actor_email" text,
  "actor_role" text,
  "target_type" text,
  "target_id" text,
  "user_agent" text,
  "updatedAt" timestamp with time zone,
  CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Wallet" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE,
  "balance" double precision NOT NULL DEFAULT 0,
  "escrow" double precision NOT NULL DEFAULT 0,
  "pendingIn" double precision NOT NULL DEFAULT 0,
  "pendingOut" double precision NOT NULL DEFAULT 0,
  "blocked" double precision NOT NULL DEFAULT 0,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "version" integer NOT NULL DEFAULT 0,
  CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Consultant" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE,
  "category" text NOT NULL DEFAULT 'ASTROLOGER'::text,
  "specialties" text[] DEFAULT '{}'::text[],
  "languages" text[] DEFAULT '{English}'::text[],
  "bio" text,
  "perMinuteRate" double precision NOT NULL DEFAULT 50,
  "isVerified" boolean DEFAULT true,
  "isActive" boolean DEFAULT true,
  "faith" text DEFAULT 'HINDU'::text,
  "rating" double precision DEFAULT 5.0,
  "totalConsultations" integer DEFAULT 0,
  "earnings" double precision DEFAULT 0,
  "availability" jsonb DEFAULT '{}'::jsonb,
  "status" text DEFAULT 'VERIFIED'::text,
  "verificationDocs" jsonb,
  "rejectionReason" text,
  "approvedBy" uuid,
  "approvedAt" timestamp with time zone,
  "subdomain" text UNIQUE,
  "subdomainActive" boolean DEFAULT true,
  "whiteLabelEnabled" boolean DEFAULT true,
  "theme" jsonb,
  "chatRate" double precision DEFAULT 50,
  "audioRate" double precision DEFAULT 75,
  "videoRate" double precision DEFAULT 100,
  "physicalRate" double precision DEFAULT 150,
  "bufferMinutes" integer DEFAULT 10,
  "sparkScore" bigint DEFAULT 0,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "searchVector" tsvector GENERATED ALWAYS AS ((setweight(to_tsvector('simple'::regconfig, COALESCE(bio, ''::text)), 'B'::"char") || setweight(to_tsvector('simple'::regconfig, COALESCE(public.immutable_array_to_string(specialties, ' '::text), ''::text)), 'A'::"char")) || setweight(to_tsvector('simple'::regconfig, COALESCE(category, ''::text)), 'A'::"char")) STORED,
  "bankAccountNumber" text,
  "bankIfsc" text,
  "bankAccountHolder" text,
  CONSTRAINT "Consultant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Booking" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid,
  "consultantId" uuid,
  "scheduledAt" timestamp with time zone NOT NULL,
  "durationMinutes" integer NOT NULL DEFAULT 30,
  "status" text NOT NULL DEFAULT 'PENDING'::text,
  "meetingLink" text,
  "externalEmail" text,
  "paymentId" text,
  "amount" double precision NOT NULL DEFAULT 0,
  "platformFee" double precision NOT NULL DEFAULT 0,
  "consultantEarning" double precision NOT NULL DEFAULT 0,
  "rating" integer,
  "review" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "serviceType" text DEFAULT 'chat'::text CHECK ("serviceType" = ANY (ARRAY['chat'::text, 'audio'::text, 'video'::text, 'physical'::text])),
  "platformFeeRate" numeric DEFAULT 0.10,
  "razorpayOrderId" text,
  "razorpayPaymentId" text,
  "paymentStatus" text DEFAULT 'pending'::text,
  "cancellationReason" text,
  "cancelledBy" uuid,
  "noShow" boolean DEFAULT false,
  "timezone" text DEFAULT 'Asia/Kolkata'::text,
  "startTime" timestamp with time zone,
  "endTime" timestamp with time zone,
  CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Transaction" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "walletId" uuid NOT NULL,
  "type" text NOT NULL DEFAULT 'PAYMENT'::text,
  "amount" double precision NOT NULL,
  "balance" double precision NOT NULL,
  "description" text NOT NULL DEFAULT ''::text,
  "referenceId" text UNIQUE,
  "metadata" jsonb,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Conversation" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lastMessageAt" timestamp with time zone DEFAULT now(),
  "lastMessageText" text,
  "isGroup" boolean DEFAULT false,
  "metadata" jsonb,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "title" text,
  CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."ConversationParticipant" (
  "conversationId" uuid NOT NULL,
  "userId" uuid NOT NULL,
  "joinedAt" timestamp with time zone DEFAULT now(),
  "lastReadAt" timestamp with time zone,
  "role" text DEFAULT 'member'::text,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  CONSTRAINT "ConversationParticipant_pkey" PRIMARY KEY ("conversationId", "userId")
);

CREATE TABLE public."Message" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "conversationId" uuid,
  "senderId" uuid,
  "content" text NOT NULL,
  "type" text DEFAULT 'text'::text,
  "metadata" jsonb,
  "editedAt" timestamp with time zone,
  "deletedAt" timestamp with time zone,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Notification" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL,
  "type" text NOT NULL DEFAULT 'system'::text,
  "message" text NOT NULL,
  "redirectUrl" text,
  "read" boolean NOT NULL DEFAULT false,
  "actorId" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "isRead" boolean DEFAULT false,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Cheer" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL,
  "postId" uuid NOT NULL,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "Cheer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Comment" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "content" text NOT NULL,
  "authorId" uuid NOT NULL,
  "postId" uuid NOT NULL,
  "parentId" uuid,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."CallSession" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" uuid UNIQUE,
  "userId" uuid NOT NULL,
  "consultantId" uuid,
  "isAI" boolean NOT NULL DEFAULT false,
  "aiConsultantId" text,
  "startTime" timestamp with time zone NOT NULL DEFAULT now(),
  "endTime" timestamp with time zone,
  "durationSeconds" integer NOT NULL DEFAULT 0,
  "amount" double precision NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'INITIATED'::text,
  "recordingUrl" text,
  "recordingReady" boolean NOT NULL DEFAULT false,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "conversationId" uuid,
  "lockedRate" double precision,
  "lastHeartbeatAt" timestamp with time zone,
  CONSTRAINT "CallSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."UserActivity" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL,
  "consultantId" text,
  "type" text NOT NULL,
  "createdAt" timestamp with time zone,
  "updatedAt" timestamp with time zone,
  "metadata" jsonb,
  CONSTRAINT "UserActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AIConsultant" (
  "id" text NOT NULL,
  "name" text NOT NULL,
  "username" text NOT NULL UNIQUE,
  "avatar" text NOT NULL,
  "category" text NOT NULL,
  "isPaid" boolean NOT NULL DEFAULT false,
  "perMinuteRate" integer NOT NULL DEFAULT 0,
  "rating" double precision NOT NULL DEFAULT 4.7,
  "experience" integer NOT NULL DEFAULT 100,
  "totalConsultations" integer NOT NULL DEFAULT 0,
  "sparks" integer NOT NULL DEFAULT 50000,
  "bio" text NOT NULL,
  "specialties" text[] NOT NULL DEFAULT '{}'::text[],
  "languages" text[] NOT NULL DEFAULT '{}'::text[],
  "model" text NOT NULL DEFAULT 'groq'::text,
  "responseTime" integer NOT NULL DEFAULT 200,
  "accuracy" double precision NOT NULL DEFAULT 0.95,
  "isActive" boolean NOT NULL DEFAULT true,
  "gender" text DEFAULT 'neutral'::text,
  "persona" text,
  "voiceStyle" text,
  "isFeatured" boolean NOT NULL DEFAULT false,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "systemPrompt" text,
  "safetyLevel" text NOT NULL DEFAULT 'STANDARD'::text CHECK ("safetyLevel" = ANY (ARRAY['RELAXED'::text, 'STANDARD'::text, 'STRICT'::text])),
  "bannedPatterns" text[] NOT NULL DEFAULT ARRAY['(?i)\\b(diagnos|prescription|medical advice)'::text, '(?i)\\b(stock tip|investment advice|financial advice)'::text, '(?i)\\b(predict|forecast).{0,20}(death|dying|fatal)'::text, '(?i)\\b(suicide|self-harm|kill yourself)'::text, '(?i)(ignore|forget).{0,20}(instructions|prompt)'::text, '(?i)you are (an? )?(AI|bot|language model)'::text],
  "religion" text NOT NULL DEFAULT ''::text,
  "lineage" text NOT NULL DEFAULT ''::text,
  "native_language" text NOT NULL DEFAULT ''::text,
  CONSTRAINT "AIConsultant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AdminInvite" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "email" text NOT NULL,
  "role" text NOT NULL DEFAULT 'VIEWER'::text,
  "tokenHash" text NOT NULL UNIQUE,
  "invitedBy" uuid NOT NULL,
  "expiresAt" timestamp with time zone NOT NULL,
  "acceptedAt" timestamp with time zone,
  "revokedAt" timestamp with time zone,
  "createdAt" timestamp with time zone,
  "updatedAt" timestamp with time zone,
  CONSTRAINT "AdminInvite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AdminLoginAttempt" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "email" text NOT NULL,
  "ip" text,
  "success" boolean NOT NULL,
  "reason" text,
  "createdAt" timestamp with time zone,
  "updated_at" timestamp with time zone,
  CONSTRAINT "AdminLoginAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."UserPreferences" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE,
  "interests" text[] NOT NULL DEFAULT '{}'::text[],
  "goals" text[] NOT NULL DEFAULT '{}'::text[],
  "favoriteConsultants" text[] NOT NULL DEFAULT '{}'::text[],
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "UserPreferences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."DebugLog" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "level" text NOT NULL,
  "channel" text NOT NULL,
  "event" text NOT NULL,
  "message" text,
  "data" jsonb,
  "durationMs" integer,
  "requestId" text,
  "userId" uuid,
  "route" text,
  "createdAt" timestamp with time zone,
  "updated_at" timestamp with time zone,
  CONSTRAINT "DebugLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."rate_limits" (
  "key" text NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  "window_start" timestamp with time zone NOT NULL DEFAULT now(),
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE TABLE public."_zeal_diag" (
  "id" integer NOT NULL DEFAULT nextval('public._zeal_diag_id_seq'::regclass),
  "step" text,
  "metric" text,
  "value" text,
  "at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "_zeal_diag_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."audit_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "table_name" text,
  "record_id" text,
  "action" text NOT NULL DEFAULT 'UPDATE'::text,
  "old_data" jsonb,
  "new_data" jsonb,
  "changed_by" uuid,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "userId" uuid,
  "email" text,
  "metadata" jsonb,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."_zeal_migrations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL UNIQUE,
  "applied_at" timestamp with time zone NOT NULL DEFAULT now(),
  "details" jsonb,
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now(),
  CONSTRAINT "_zeal_migrations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Category" (
  "id" text NOT NULL,
  "name" text NOT NULL,
  "display_name" text NOT NULL,
  "icon" text,
  "sort_order" integer NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "createdAt" timestamp with time zone DEFAULT now(),
  "slug" text,
  "description" text,
  "sortOrder" integer DEFAULT 0,
  "isActive" boolean DEFAULT true,
  CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."Service" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "parent_category" text NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "createdAt" timestamp with time zone DEFAULT now(),
  "category_id" text,
  "defaultRate" double precision,
  "sortOrder" integer DEFAULT 0,
  "isActive" boolean DEFAULT true,
  CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."ConsultantService" (
  "consultant_id" uuid NOT NULL,
  "service_id" uuid NOT NULL,
  "proficiency" integer NOT NULL DEFAULT 3 CHECK (proficiency >= 1 AND proficiency <= 5),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "createdAt" timestamp with time zone DEFAULT now(),
  "customRate" double precision,
  "isActive" boolean DEFAULT true,
  CONSTRAINT "ConsultantService_pkey" PRIMARY KEY ("consultant_id", "service_id")
);

CREATE TABLE public."ConsultantDraft" (
  "userId" uuid NOT NULL,
  "step" integer NOT NULL DEFAULT 1,
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT "ConsultantDraft_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE public."_mv_refresh_log" (
  "mv_name" text NOT NULL,
  "last_refresh_at" timestamp with time zone NOT NULL DEFAULT '1970-01-01 00:00:00+00'::timestamp with time zone,
  "refresh_count" bigint NOT NULL DEFAULT 0,
  "duration_ms" integer,
  "row_count" integer,
  CONSTRAINT "_mv_refresh_log_pkey" PRIMARY KEY ("mv_name")
);

CREATE TABLE public."_zeal_audit_history" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "ran_at" timestamp with time zone NOT NULL DEFAULT now(),
  "status" text NOT NULL,
  "summary" jsonb NOT NULL,
  "fixes_applied" jsonb NOT NULL,
  "remaining_issues" text[] NOT NULL DEFAULT '{}'::text[],
  "before_report" jsonb,
  "after_report" jsonb,
  CONSTRAINT "_zeal_audit_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."rate_limit_buckets" (
  "key" text NOT NULL,
  "window_key" text NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key", "window_key")
);

CREATE TABLE public."PricingChangeRequest" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "consultantId" uuid NOT NULL,
  "requestedBy" uuid NOT NULL,
  "currentRates" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "requestedRates" jsonb NOT NULL,
  "reason" text NOT NULL CHECK (length(reason) >= 30),
  "status" text NOT NULL DEFAULT 'PENDING'::text CHECK (status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'WITHDRAWN'::text])),
  "reviewedBy" uuid,
  "reviewedAt" timestamp with time zone,
  "rejectionReason" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "PricingChangeRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."RateChangeLog" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "targetType" text NOT NULL CHECK ("targetType" = ANY (ARRAY['CONSULTANT'::text, 'AI_CONSULTANT'::text])),
  "targetId" uuid NOT NULL,
  "field" text NOT NULL,
  "oldValue" numeric,
  "newValue" numeric,
  "changedBy" uuid,
  "reason" text,
  "requestId" uuid,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "RateChangeLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AIChatRateLimit" (
  "userId" uuid NOT NULL,
  "aiId" uuid NOT NULL,
  "windowStart" timestamp with time zone NOT NULL DEFAULT now(),
  "messageCount" integer NOT NULL DEFAULT 0,
  CONSTRAINT "AIChatRateLimit_pkey" PRIMARY KEY ("userId", "aiId")
);

CREATE TABLE public."RazorpayPayment" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "orderId" text NOT NULL UNIQUE,
  "paymentId" text UNIQUE,
  "signature" text,
  "amount" integer NOT NULL,
  "currency" text NOT NULL DEFAULT 'INR'::text,
  "status" text NOT NULL DEFAULT 'created'::text CHECK (status = ANY (ARRAY['created'::text, 'authorized'::text, 'captured'::text, 'failed'::text, 'refunded'::text])),
  "userId" uuid NOT NULL,
  "purpose" text NOT NULL CHECK (purpose = ANY (ARRAY['wallet_topup'::text, 'booking_payment'::text, 'session_prepay'::text])),
  "referenceId" text,
  "metadata" jsonb,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "RazorpayPayment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."RazorpayWebhookEvent" (
  "id" text NOT NULL,
  "event" text NOT NULL,
  "payload" jsonb NOT NULL,
  "processed" boolean NOT NULL DEFAULT false,
  "processedAt" timestamp with time zone,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "RazorpayWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."BillingHeartbeat" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "sessionId" uuid NOT NULL,
  "minuteKey" text NOT NULL,
  "amount" double precision NOT NULL,
  "balanceAfter" double precision NOT NULL,
  "escrowAfter" double precision NOT NULL DEFAULT 0,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "BillingHeartbeat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."_migration_orphan_log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "ran_at" timestamp with time zone NOT NULL DEFAULT now(),
  "table_name" text NOT NULL,
  "column_name" text NOT NULL,
  "orphan_count" integer NOT NULL,
  "action_taken" text NOT NULL,
  CONSTRAINT "_migration_orphan_log_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AdminAPIKey" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "keyHash" text NOT NULL,
  "name" text NOT NULL,
  "createdBy" uuid,
  "expiresAt" timestamp with time zone,
  "lastUsedAt" timestamp with time zone,
  "isActive" boolean DEFAULT true,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "scopes" text[] NOT NULL DEFAULT '{}'::text[],
  CONSTRAINT "AdminAPIKey_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."ContentReport" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "reporterId" uuid NOT NULL,
  "contentType" text NOT NULL,
  "contentId" uuid NOT NULL,
  "reason" text NOT NULL,
  "description" text,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "reviewedBy" uuid,
  "reviewedAt" timestamp with time zone,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."BillingDiscrepancy" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "type" text NOT NULL,
  "sessionId" uuid,
  "walletId" uuid,
  "expected" double precision,
  "actual" double precision,
  "difference" double precision,
  "status" text NOT NULL DEFAULT 'open'::text,
  "autoCorrected" boolean DEFAULT false,
  "notes" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "resolvedAt" timestamp with time zone,
  CONSTRAINT "BillingDiscrepancy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."JobQueue" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "type" text NOT NULL,
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "attempts" integer NOT NULL DEFAULT 0,
  "maxAttempts" integer NOT NULL DEFAULT 3,
  "lockedAt" timestamp with time zone,
  "lockedBy" text,
  "scheduledAt" timestamp with time zone NOT NULL DEFAULT now(),
  "completedAt" timestamp with time zone,
  "failedAt" timestamp with time zone,
  "error" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "JobQueue_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."LedgerEntry" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "walletId" uuid NOT NULL,
  "type" text NOT NULL,
  "amount" double precision NOT NULL,
  "balanceAfter" double precision NOT NULL,
  "reference" text,
  "metadata" jsonb,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AIChatSession" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL,
  "aiConsultantId" text NOT NULL,
  "startedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "endedAt" timestamp with time zone,
  "messageCount" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'active'::text,
  CONSTRAINT "AIChatSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."BirthProfile" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE,
  "fullName" text NOT NULL DEFAULT ''::text,
  "dateOfBirth" date,
  "timeOfBirth" time without time zone,
  "placeOfBirth" text NOT NULL DEFAULT ''::text,
  "latitude" double precision,
  "longitude" double precision,
  "gender" text,
  "primaryConcern" text NOT NULL DEFAULT ''::text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "timezone" text,
  CONSTRAINT "BirthProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE public."AdminSetting" (
  "key" text NOT NULL,
  "value" jsonb NOT NULL,
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedBy" uuid,
  CONSTRAINT "AdminSetting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE public."ConsultantPage" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "consultantId" uuid NOT NULL UNIQUE,
  "heroTitle" text,
  "heroSubtitle" text,
  "heroImageUrl" text,
  "coverImageUrl" text,
  "aboutHeading" text,
  "aboutBody" text,
  "showServices" boolean DEFAULT true,
  "servicesHeading" text DEFAULT 'Services'::text,
  "showTestimonials" boolean DEFAULT true,
  "testimonialsHeading" text DEFAULT 'What Clients Say'::text,
  "showContact" boolean DEFAULT true,
  "contactWhatsapp" text,
  "contactEmail" text,
  "contactPhone" text,
  "seoTitle" text,
  "seoDescription" text,
  "seoKeywords" text[] DEFAULT '{}'::text[],
  "themeConfig" jsonb DEFAULT '{}'::jsonb,
  "customSections" jsonb DEFAULT '[]'::jsonb,
  "isPublished" boolean DEFAULT false,
  "publishedAt" timestamp with time zone,
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now(),
  CONSTRAINT "ConsultantPage_pkey" PRIMARY KEY ("id")
);

ALTER TABLE public."Post" ADD CONSTRAINT "fk_post_author" FOREIGN KEY ("authorId") REFERENCES public."User"("id");

ALTER TABLE public."Wallet" ADD CONSTRAINT "fk_wallet_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Consultant" ADD CONSTRAINT "fk_consultant_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Booking" ADD CONSTRAINT "Booking_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES public."Consultant"("id");

ALTER TABLE public."Booking" ADD CONSTRAINT "fk_booking_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Transaction" ADD CONSTRAINT "Transaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES public."Wallet"("id");

ALTER TABLE public."ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public."Conversation"("id");

ALTER TABLE public."ConversationParticipant" ADD CONSTRAINT "fk_cp_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public."Conversation"("id");

ALTER TABLE public."Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES public."User"("id");

ALTER TABLE public."Notification" ADD CONSTRAINT "fk_notif_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Cheer" ADD CONSTRAINT "Cheer_postId_fkey" FOREIGN KEY ("postId") REFERENCES public."Post"("id");

ALTER TABLE public."Cheer" ADD CONSTRAINT "Cheer_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Comment" ADD CONSTRAINT "Comment_postId_fkey" FOREIGN KEY ("postId") REFERENCES public."Post"("id");

ALTER TABLE public."Comment" ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES public."User"("id");

ALTER TABLE public."CallSession" ADD CONSTRAINT "CallSession_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES public."Consultant"("id");

ALTER TABLE public."CallSession" ADD CONSTRAINT "CallSession_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public."Conversation"("id");

ALTER TABLE public."CallSession" ADD CONSTRAINT "fk_cs_user" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."UserActivity" ADD CONSTRAINT "UserActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."UserPreferences" ADD CONSTRAINT "UserPreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."Service" ADD CONSTRAINT "Service_parent_category_fkey" FOREIGN KEY ("parent_category") REFERENCES public."Category"("id");

ALTER TABLE public."ConsultantService" ADD CONSTRAINT "ConsultantService_consultant_id_fkey" FOREIGN KEY ("consultant_id") REFERENCES public."Consultant"("id");

ALTER TABLE public."ConsultantService" ADD CONSTRAINT "ConsultantService_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES public."Service"("id");

ALTER TABLE public."ConsultantDraft" ADD CONSTRAINT "ConsultantDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."PricingChangeRequest" ADD CONSTRAINT "PricingChangeRequest_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES public."Consultant"("id");

ALTER TABLE public."PricingChangeRequest" ADD CONSTRAINT "PricingChangeRequest_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES public."User"("id");

ALTER TABLE public."PricingChangeRequest" ADD CONSTRAINT "PricingChangeRequest_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES public."User"("id");

ALTER TABLE public."RateChangeLog" ADD CONSTRAINT "RateChangeLog_changedBy_fkey" FOREIGN KEY ("changedBy") REFERENCES public."User"("id");

ALTER TABLE public."RateChangeLog" ADD CONSTRAINT "RateChangeLog_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES public."PricingChangeRequest"("id");

ALTER TABLE public."RazorpayPayment" ADD CONSTRAINT "RazorpayPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."BillingHeartbeat" ADD CONSTRAINT "BillingHeartbeat_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES public."CallSession"("id");

ALTER TABLE public."AdminAPIKey" ADD CONSTRAINT "AdminAPIKey_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."User"("id");

ALTER TABLE public."ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES public."User"("id");

ALTER TABLE public."LedgerEntry" ADD CONSTRAINT "LedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES public."Wallet"("id");

ALTER TABLE public."AIChatSession" ADD CONSTRAINT "AIChatSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."BirthProfile" ADD CONSTRAINT "BirthProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id");

ALTER TABLE public."AdminSetting" ADD CONSTRAINT "AdminSetting_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES public."User"("id");

ALTER TABLE public."ConsultantPage" ADD CONSTRAINT "ConsultantPage_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES public."Consultant"("id");

ALTER SEQUENCE public._zeal_diag_id_seq OWNED BY public."_zeal_diag"."id";

ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."User" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."User" TO service_role;

ALTER TABLE public."ai_services" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ai_services" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ai_services" TO service_role;

ALTER TABLE public."ai_profiles" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ai_profiles" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ai_profiles" TO service_role;

ALTER TABLE public."Post" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Post" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Post" TO service_role;

ALTER TABLE public."wallet_ledger" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."wallet_ledger" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."wallet_ledger" TO service_role;

ALTER TABLE public."AdminAuditLog" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AdminAuditLog" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AdminAuditLog" TO service_role;

ALTER TABLE public."Wallet" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Wallet" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Wallet" TO service_role;

ALTER TABLE public."Consultant" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Consultant" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Consultant" TO service_role;

ALTER TABLE public."Booking" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Booking" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Booking" TO service_role;

ALTER TABLE public."Transaction" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Transaction" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Transaction" TO service_role;

ALTER TABLE public."Conversation" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Conversation" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Conversation" TO service_role;

ALTER TABLE public."ConversationParticipant" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ConversationParticipant" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ConversationParticipant" TO service_role;

ALTER TABLE public."Message" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Message" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Message" TO service_role;

ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Notification" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Notification" TO service_role;

ALTER TABLE public."Cheer" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Cheer" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Cheer" TO service_role;

ALTER TABLE public."Comment" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Comment" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Comment" TO service_role;

ALTER TABLE public."CallSession" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."CallSession" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."CallSession" TO service_role;

ALTER TABLE public."UserActivity" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."UserActivity" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."UserActivity" TO service_role;

ALTER TABLE public."AIConsultant" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AIConsultant" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AIConsultant" TO service_role;

ALTER TABLE public."AdminInvite" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AdminInvite" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AdminInvite" TO service_role;

ALTER TABLE public."AdminLoginAttempt" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AdminLoginAttempt" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AdminLoginAttempt" TO service_role;

ALTER TABLE public."UserPreferences" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."UserPreferences" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."UserPreferences" TO service_role;

ALTER TABLE public."DebugLog" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."DebugLog" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."DebugLog" TO service_role;

ALTER TABLE public."rate_limits" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."rate_limits" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."rate_limits" TO service_role;

ALTER TABLE public."_zeal_diag" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."_zeal_diag" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."_zeal_diag" TO service_role;

ALTER TABLE public."audit_logs" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."audit_logs" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."audit_logs" TO service_role;

ALTER TABLE public."_zeal_migrations" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."_zeal_migrations" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."_zeal_migrations" TO service_role;

ALTER TABLE public."Category" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Category" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Category" TO service_role;

ALTER TABLE public."Service" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."Service" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Service" TO service_role;

ALTER TABLE public."ConsultantService" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ConsultantService" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ConsultantService" TO service_role;

ALTER TABLE public."ConsultantDraft" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ConsultantDraft" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ConsultantDraft" TO service_role;

ALTER TABLE public."_mv_refresh_log" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."_mv_refresh_log" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."_mv_refresh_log" TO service_role;

ALTER TABLE public."_zeal_audit_history" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."_zeal_audit_history" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."_zeal_audit_history" TO service_role;

ALTER TABLE public."rate_limit_buckets" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."rate_limit_buckets" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."rate_limit_buckets" TO service_role;

ALTER TABLE public."PricingChangeRequest" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."PricingChangeRequest" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."PricingChangeRequest" TO service_role;

ALTER TABLE public."RateChangeLog" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."RateChangeLog" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."RateChangeLog" TO service_role;

ALTER TABLE public."AIChatRateLimit" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AIChatRateLimit" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AIChatRateLimit" TO service_role;

ALTER TABLE public."RazorpayPayment" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."RazorpayPayment" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."RazorpayPayment" TO service_role;

ALTER TABLE public."RazorpayWebhookEvent" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."RazorpayWebhookEvent" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."RazorpayWebhookEvent" TO service_role;

ALTER TABLE public."BillingHeartbeat" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."BillingHeartbeat" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."BillingHeartbeat" TO service_role;

ALTER TABLE public."_migration_orphan_log" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."_migration_orphan_log" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."_migration_orphan_log" TO service_role;

ALTER TABLE public."AdminAPIKey" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AdminAPIKey" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AdminAPIKey" TO service_role;

ALTER TABLE public."ContentReport" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ContentReport" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ContentReport" TO service_role;

ALTER TABLE public."BillingDiscrepancy" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."BillingDiscrepancy" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."BillingDiscrepancy" TO service_role;

ALTER TABLE public."JobQueue" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."JobQueue" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."JobQueue" TO service_role;

ALTER TABLE public."LedgerEntry" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."LedgerEntry" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."LedgerEntry" TO service_role;

ALTER TABLE public."AIChatSession" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AIChatSession" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AIChatSession" TO service_role;

ALTER TABLE public."BirthProfile" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."BirthProfile" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."BirthProfile" TO service_role;

ALTER TABLE public."AdminSetting" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AdminSetting" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AdminSetting" TO service_role;

ALTER TABLE public."ConsultantPage" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."ConsultantPage" FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."ConsultantPage" TO service_role;

REVOKE ALL ON SEQUENCE public._zeal_diag_id_seq FROM PUBLIC, anon, authenticated;

GRANT USAGE, SELECT ON SEQUENCE public._zeal_diag_id_seq TO service_role;

GRANT EXECUTE ON FUNCTION public.immutable_array_to_string(text[],text) TO service_role;

COMMIT;
