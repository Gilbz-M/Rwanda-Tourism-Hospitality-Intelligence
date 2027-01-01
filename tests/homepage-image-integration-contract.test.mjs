import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("database commit is attempt-scoped and rechecks automatic publication gates", async () => {
  const migration = await read("supabase/migrations/20261231120000_homepage_image_publication_safety.sql");
  assert.match(migration, /classification_attempt_id = p_attempt_id/);
  assert.match(migration, /automatic_publication_enabled = true/);
  assert.match(migration, /p_confidence >= s  assert.match(actions, /replacement_for: replacementFor \|\| null/);
.confidence_threshold/);
  assert.match(migration, /usage_rights_confirmed = true/);
  assert.match(migration, /classification_privacy_flags = coalesce/);
  assert.match(migration, /grant execute on function public\.complete_homepage_image_attempt[\s\S]*to service_role/);
});

test("homepage uploads always enter AI classification and cannot bypass safety through manual assignment", async () => {
  const actions = await read("app/admin/homepage/actions.ts");
  const upload = actions.slice(actions.indexOf("export async function uploadHomepageImages"), actions.indexOf("export async function setHomepageImageEnabled"));
  assert.match(upload, /classification_status: "uploaded"/);
  assert.match(upload, /classification_attempts").insert/);
  assert.match(upload, /homepage\/image\.uploaded/);
  assert.doesNotMatch(actions, /assignHomepageImageSector|manual_safety_confirmed|manual_suitability_confirmed/);
  const form = await read("components/admin/homepage/image-upload-form.tsx");
  assert.doesNotMatch(form, /name="sector"/);
});

test("replacement stays staged until the new image is automatically published", async () => {
  const migration = await read("supabase/migrations/20270101190000_homepage_image_staged_replacement.sql");
  const actions = await read("app/admin/homepage/actions.ts");
  const worker = await read("lib/inngest/homepage-images.ts");
  assert.match(migration, /add column if not exists replacement_for/);
  assert.match(actions, /replacement_for: replacementFor \|\| null/);
  assert.match(worker, /committed === "committed_public" && image\.replacement_for/);
  assert.match(worker, /Replaced by a new photograph that passed all automatic publication checks/);
});

test("queue delivery is recoverable and duplicate events use stable attempt IDs", async () => {
  const worker = await read("lib/inngest/homepage-images.ts");
  assert.match(worker, /triggers: \[\{ cron: "\* \* \* \* \*" \}\]/);
  assert.match(worker, /id: `homepage-image-\$\{item\.attempt_id\}`/);
  assert.match(worker, /eq\("status", "queued"\)/);
  assert.match(worker, /dispatch_retry_pending/);
});

test("stale attempts recover through a registered, bounded worker and remain private", async () => {
  const migration = await read("supabase/migrations/20261231120000_homepage_image_publication_safety.sql");
  const worker = await read("lib/inngest/homepage-images.ts");
  const route = await read("app/api/inngest/route.ts");
  assert.match(migration, /h\.classification_status = 'processing'[\s\S]*a\.status = 'processing'/);
  assert.match(migration, /classification_attempt_id = s\.attempt_id[\s\S]*classification_status = 'processing'/);
  assert.match(migration, /classification_status = 'failed'[\s\S]*is_enabled = false/);
  assert.match(worker, /recover_stale_homepage_image_attempts/);
  assert.match(worker, /15 \* 60 \* 1000/);
  assert.match(route, /recoverStaleHomepageImageClassifications/);
});

test("readiness uses Supabase Storage bucket fields and requires the restricted policy check", async () => {
  const readiness = await read("lib/homepage-images/readiness.ts");
  assert.match(readiness, /bucket\.file_size_limit/);
  assert.match(readiness, /bucket\.allowed_mime_types/);
  assert.match(readiness, /check_homepage_image_storage_readiness/);
  assert.match(readiness, /status: "unverified"/);
  assert.doesNotMatch(readiness, /bucket\.fileSizeLimit|bucket\.allowedMimeTypes/);
});

test("upload server action requires rights confirmation and verified storage readiness", async () => {
  const actions = await read("app/admin/homepage/actions.ts");
  assert.match(actions, /rights_confirmed"\) !== "yes"/);
  assert.match(actions, /inspectHomepageImageReadiness\(admin\)/);
  assert.match(actions, /if \(!readiness\.ready\)/);
  assert.match(actions, /const attemptId = crypto\.randomUUID\(\)/);
  assert.match(actions, /replacement_for: replacementFor/);
});

test("homepage-only automatic publication is enabled by explicit policy with an 85 percent default", async () => {
  const migration = await read("supabase/migrations/20261231120000_homepage_image_publication_safety.sql");
  assert.match(migration, /automatic_publication_enabled boolean not null default true/);
  assert.match(migration, /values \(true, true, 0\.850\)/);
  assert.match(migration, /confidence_threshold numeric\(4,3\) not null default 0\.850/);
});

test("private bucket and public proxy require eligible, enabled photos", async () => {
  const original = await read("supabase/migrations/20261230_homepage_image_slideshows.sql");
  const safety = await read("supabase/migrations/20261231120000_homepage_image_publication_safety.sql");
  const proxy = await read("app/api/homepage-images/[id]/route.ts");
  assert.match(original, /'homepage-images',[\s\S]*false/);
  assert.match(safety, /usage_rights_confirmed = true/);
  assert.match(safety, /classification_suitable = true/);
  assert.match(safety, /grant select on public\.homepage_image_sectors to anon/);
  assert.match(proxy, /isHomepageImagePublic\(image, activeSector\)/);
  assert.match(proxy, /storage_path/);
});

test("AI completion cannot approve, publish research, or change institutional publication permissions", async () => {
  const worker = await read("lib/inngest/homepage-images.ts");
  assert.doesNotMatch(worker, /from\("publications"\)/);
  assert.doesNotMatch(worker, /editorial|approve|research publication/i);
  assert.match(worker, /complete_homepage_image_attempt/);
});
