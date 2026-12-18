# ZEAL — Phase 14D: Financial API Deep Security & Integrity Audit

**Date:** 2026-12-19  
**Mode:** Read-only audit (zero source modifications, zero DB writes, zero commits/pushes/deployments)

---

## 1. Audited Financial API Handlers

| Endpoint | Auth & Role | API Key Scope | Maintenance Guard | Input Validation | RPC / DB Op | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `POST /api/admin/wallet/topup` | `requireAdminAPI("ADMIN")` | `wallet:credit` | `isPaymentMaintenance()` (`503`) | Zod: `userId` UUID, `0 < amount <= 100,000`, required `referenceId` | Target `User` lookup + `credit_funds_safe` RPC | **PASS (source)** |
| `GET /api/admin/withdrawals` | `requireAdminAPI("ADMIN")` | N/A | Read-only (allowed during maintenance) | Fixed `.limit(200)` | `Transaction` (`WITHDRAWAL_REQUEST`) + `Wallet` + `User` | **PASS (source)** |
| `POST /api/admin/withdrawals` | `requireAdminAPI("ADMIN")` | `withdraw:process` | `isPaymentMaintenance()` (`503`) | UUID `transactionId`, `action ∈ {APPROVE, REJECT}` | Withdrawal decision RPC | **PASS (source)** |
| `POST /api/consultant-portal/withdraw` | `supabase.auth.getUser()` | N/A | `isPaymentMaintenance()` (`503`) | Zod: `0 < amount <= 100,000`, UPI regex, UUID `referenceId`, dynamic `minimumWithdrawalRupees` | `request_withdrawal` RPC (`p_actor: user.id`) | **PASS (source)** |

## 2. Database & RPC Findings
- **`credit_funds_safe`** and **`request_withdrawal`** are defined across migration history (`0000_consolidated_idempotent.sql`, `010_enterprise_ledger_extensions.sql`, `20261020150000_withdrawals_fix.sql`, `990_phase1_financial_core.sql`).
- **Informational Observations:**
  1. `POST /api/admin/wallet/topup` verifies target `User` existence before calling `credit_funds_safe` and requires an explicit `referenceId` for idempotency.
  2. `POST /api/consultant-portal/withdraw` enforces both the dynamic `minimumWithdrawalRupees` floor from `getPlatformSettings()` and an idempotent UUID `referenceId`.
  3. **Unresolved / Requires Hosted DB Inspection:** Live PostgreSQL `EXECUTE` grants, RLS policies, and active function signatures for `credit_funds_safe` and `request_withdrawal` on the hosted database could not be verified without staging DB credentials.

## 3. Protected Areas & Restrictions
- **AI Consultants:** `0` files modified.
- **Source Code / DB:** `0` modifications. No commits, pushes, deployments, or production migrations performed.

---

## 4. Phase 14E — Effective Migration SQL & Security Analysis

### Critical Finding (Potential Hosted Vulnerability — Verify Immediately on Staging/Prod)
- **Migration:** `supabase/migrations/990_phase1_financial_core.sql:109-141`
- **Issue:** `public.credit_funds_safe(text, double precision, text, text)` is `SECURITY DEFINER SET search_path = public` with **no internal `auth.uid()` or admin role check**, and lines 140–141 explicitly run:
  ```sql
  GRANT EXECUTE ON FUNCTION public.credit_funds_safe(text,double precision,text,text)
    TO authenticated, anon;
  ```
- **Risk:** Unless a later migration revoked `EXECUTE` from `anon`/`authenticated` on the hosted database, any caller could invoke `credit_funds_safe` directly via PostgREST RPC to credit arbitrary funds.
- **Recommended Minimal Fix (for release proposal, NOT applied here):** `REVOKE EXECUTE ON FUNCTION public.credit_funds_safe(text, double precision, text, text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;` and validate caller privileges inside the RPC.

### Atomicity & Concurrency Analysis
- **`credit_funds_safe` (`990_phase1_financial_core.sql:109-139`):** Uses `SELECT ... FOR UPDATE` on `Wallet` + atomic `Wallet` update and `Transaction` insert + `referenceId` idempotency lookup.
- **`request_withdrawal` (`20261020150000_withdrawals_fix.sql:19-50`):** Uses `SELECT ... FOR UPDATE` on `Wallet`, checks `balance < p_amount`, atomically decrements `balance` and increments `pendingOut`, and inserts `WITHDRAWAL_REQUEST`. Derives `v_uid := (SELECT auth.uid())`, preventing cross-consultant withdrawal.
- **`process_withdrawal` (`20261020150000_withdrawals_fix.sql:55-90`):** Checks `p_actor_id` role in `('SUPER_ADMIN','ADMIN','SUPPORT')`, locks `Transaction` with `FOR UPDATE`, reconciles `pendingOut`, and marks `pending: false`.

### Read-Only Verification Queries Required on Hosted Staging/Prod
```sql
SELECT p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('credit_funds_safe', 'request_withdrawal', 'process_withdrawal', 'hold_in_escrow_safe');
```

- **Strict Read-Only:** Zero source code modified, zero DB writes, zero commits/pushes/deployments. Zero protected AI consultant files modified.

---

## 5. Phase 14F — Migration-Derived Permission Matrix & Actor-Spoofing Analysis

| Function | Signature | `anon` | `authenticated` | `service_role` | Internal `auth.uid()` Check | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| `credit_funds_safe` | `(text, double precision, text, text)` | **YES** (`990_phase1_financial_core.sql:140`, `900_zeal_fix_all.sql:26`) | **YES** | YES | **NO** | **CRITICAL** (arbitrary credit if not revoked on hosted DB) |
| `hold_in_escrow_safe` | `(text, double precision, text, text)` | No | **YES** (`990_phase1_financial_core.sql:174`, `900_zeal_fix_all.sql:45`) | YES | No | **HIGH** (verify on hosted DB) |
| `request_withdrawal` | `(double precision, text, text)` | No | **YES** (`20261020150000_withdrawals_fix.sql:50`) | YES | **YES** (`v_uid := auth.uid()`) | **LOW** |
| `process_withdrawal` | `(text, text, uuid)` | No | **YES** (`20261020150000_withdrawals_fix.sql:109`) | YES | **NO** (trusts caller-supplied `p_actor_id`) | **CRITICAL** (admin actor-spoofing if not revoked from `authenticated`) |

### Minimal Remediation Proposal (NOT Applied in This Read-Only Phase)
- Revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` on `credit_funds_safe`, `hold_in_escrow_safe`, and `process_withdrawal`; grant only to `service_role`.
- Verify live grants on staging/production with the `pg_proc` / `has_function_privilege()` query in Section 4 above.
- **Note:** `supabase/release/consultant-financial-repair.sql` already contains proposed hardening awaiting staging rollback dry run.
- **Strict Read-Only:** Zero source code modified, zero DB writes, zero commits/pushes/deployments.

---

## 6. Phase 14G — Review of `supabase/release/consultant-financial-repair.sql`
- **Lines 586–625:** Properly runs `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` and `GRANT EXECUTE ... TO service_role` for `credit_funds_safe`, `hold_in_escrow_safe`, `booking_decision`, `reserve_booking_checkout`, `record_booking_checkout`, `apply_razorpay_event`, and `apply_verified_wallet_capture`, plus a built-in `DO $verify$` assertion block.
- **One Gap Identified:** `public.process_withdrawal(text, text, uuid)` is **not included** in the `REVOKE ALL` / `GRANT EXECUTE` / `DO $verify$` block at lines 586–625. Recommend adding it to the release proposal before staging execution.
- **Hosted Staging Verification:** **BLOCKED** — authorized read-only staging DB credentials unavailable.
- **Strict Read-Only:** Zero source code modified, zero DB writes, zero commits/pushes/deployments. Zero protected AI consultant files modified.

---

## 7. Phase 14H — `process_withdrawal` Caller Verification & Remediation Proposal
- **Only Application Caller:** [apps/web/app/api/admin/withdrawals/route.ts:89](file:///d:/Company%20Projects/zeal/apps/web/app/api/admin/withdrawals/route.ts#L89) — executes via `admin` (`service_role` client) after `isPaymentMaintenance()`, `requireAdminAPI("ADMIN")`, and `hasAPIScope(guard, "withdraw:process")`.
- **Exact Proposed SQL Addition (NOT applied to `consultant-financial-repair.sql` in this read-only phase):**
  ```sql
  REVOKE ALL ON FUNCTION public.process_withdrawal(text, text, uuid)
    FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.process_withdrawal(text, text, uuid)
    TO service_role;
  ```
  And add `'public.process_withdrawal(text,text,uuid)'` to the `DO $verify$` array at `consultant-financial-repair.sql:611-619`.
- **Strict Read-Only:** Zero source/SQL files modified, zero DB writes, zero commits/pushes/deployments. Zero protected AI consultant files modified.
