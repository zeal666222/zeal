const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { startBatchBPostgres } = require("./fixtures/batch-b-postgres.cjs");

const embedded = process.env.ZEAL_BATCH_B_EMBEDDED_POSTGRES;
const root = resolve(__dirname, "../../..");
const read = (name) => readFileSync(resolve(root, name), "utf8");
const staff = "00000000-0000-0000-0000-000000000004";
const applicant = "00000000-0000-0000-0000-000000000006";
const consultant = "10000000-0000-4000-8000-000000000006";
const verify = (actor) => `SELECT public.verify_consultant('${consultant}','${actor}','APPROVE',NULL)`;

test("staff review permits the exact profile transition through both guards", { skip: !embedded }, async (t) => {
  const db = await startBatchBPostgres(embedded);
  t.after(db.stop);
  const checkedIn = read("supabase/migrations/20261206000100_repair_profile_persistence.sql");
  const guard = checkedIn.slice(checkedIn.indexOf("CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()"),
    checkedIn.indexOf("-- Deployed databases may"));
  const reportedGuard = `
    CREATE FUNCTION public.protect_user_profile_fields() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NEW.role, NEW."isVerified", NEW.sparks, NEW."sparkScore")
           IS DISTINCT FROM (OLD.role, OLD."isVerified", OLD.sparks, OLD."sparkScore") THEN
        RAISE EXCEPTION 'protected profile fields' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER protect_user_profile_fields_trigger BEFORE UPDATE ON public."User"
      FOR EACH ROW EXECUTE FUNCTION public.protect_user_profile_fields();
  `;
  await db.sql(guard + reportedGuard);
  await assert.rejects(db.sql("SET ROLE service_role; " + verify(staff)), /protected profile fields/);
  assert.equal(await db.sql(`SELECT status FROM public."Consultant" WHERE id='${consultant}'`), "PENDING");

  const proposal = read("supabase/release/consultant-review-profile-protection.sql");
  const exception = "AND NOT public.is_consultant_review_profile_write(to_jsonb(OLD), to_jsonb(NEW)) THEN";
  await db.sql(proposal.replace(/ROLLBACK;\s*$/, "") +
    guard.replace(") THEN", ") " + exception) +
    reportedGuard.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION")
      .replace("CREATE TRIGGER", "CREATE OR REPLACE TRIGGER")
      .replace('IS DISTINCT FROM (OLD.role, OLD."isVerified", OLD.sparks, OLD."sparkScore") THEN',
        'IS DISTINCT FROM (OLD.role, OLD."isVerified", OLD.sparks, OLD."sparkScore") ' + exception) +
    "COMMIT;");

  await assert.rejects(db.sql(`SET ROLE authenticated; SET fixture.actor='${applicant}'; ${verify(staff)}`), /permission denied/);
  await assert.rejects(db.sql(`SET ROLE authenticated; SET fixture.actor='${applicant}';
    UPDATE public."User" SET role='SUPER_ADMIN', "isVerified"=true WHERE id='${applicant}'`), /protected profile fields|Role is assigned|Privilege|Profile privilege/);
  await assert.rejects(db.sql(`SET ROLE service_role;
    UPDATE public."User" SET "isVerified"=true WHERE id='${applicant}'`), /protected profile fields/);
  assert.equal(JSON.parse(await db.sql("SET ROLE service_role; " + verify(applicant))).error, "forbidden");
  assert.equal(JSON.parse(await db.sql(`SET ROLE service_role; SET fixture.actor='${staff}'; ${verify(staff)}`)).success, true);
  assert.equal(await db.sql(`SELECT role, "isVerified" FROM public."User" WHERE id='${applicant}'`), "CLIENT_ADMIN|t");
  assert.equal(await db.sql("SELECT count(*) FROM private_consultant_review.profile_write"), "0");
  await assert.rejects(db.sql(`SET ROLE service_role;
    UPDATE public."User" SET sparks=sparks+1 WHERE id='${applicant}'`), /protected profile fields/);
});
