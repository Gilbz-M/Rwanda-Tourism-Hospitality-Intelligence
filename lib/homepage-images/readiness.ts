import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { HomepageReadinessCheck } from "./types";

const schemaRequirements = [
  {
    key: "image-table",
    label: "Homepage image table",
  },
  {
    key: "editor-metadata",
    label: "Image editor metadata",
  },
  {
    key: "publication-safety-columns",
    label: "Rights and publication safeguards",
  },
  {
    key: "settings-table",
    label: "Publication settings",
  },
  {
    key: "sectors-table",
    label: "Active sector configuration",
  },
  {
    key: "attempts-table",
    label: "Classification attempt history",
  },
  {
    key: "events-table",
    label: "Administrator action history",
  },
] as const;

function schemaErrorCheck(
  requirement: (typeof schemaRequirements)[number],
  error: { code?: string | null } | null,
): HomepageReadinessCheck {
  if (!error) {
    return {
      key: requirement.key,
      label: requirement.label,
      status: "ready",
      detail: "The required table and columns are available through Supabase.",
      action: "No action required.",
    };
  }

  if (error.code === "PGRST205" || error.code === "42P01") {
    return {
      key: requirement.key,
      label: requirement.label,
      status: "missing",
      detail: "Supabase cannot find this table in the configured project.",
      action:
        "Confirm the target project, apply the homepage migrations in order after approval, then refresh the schema cache if needed.",
    };
  }

  if (error.code === "PGRST204" || error.code === "42703") {
    return {
      key: requirement.key,
      label: requirement.label,
      status: "missing",
      detail: "One or more required columns are absent from the exposed schema.",
      action:
        "Review the migration state for this project and apply the missing migration after approval.",
    };
  }

  return {
    key: requirement.key,
    label: requirement.label,
    status: "unverified",
    detail: `Supabase did not verify this requirement (${error.code || "unknown error"}).`,
    action:
      "Check Supabase connectivity, grants, and the PostgREST schema cache; do not enable uploads until verified.",
  };
}

function policyCheckResult(value: unknown): {
  ready: boolean;
  reason: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      ready: false,
      reason: "The database returned an invalid readiness result.",
    };
  }

  const checks = value as Record<string, unknown>;
  const failed = Object.entries(checks)
    .filter(([key, result]) => key !== "all_ready" && result !== true)
    .map(([key]) => key);

  if (checks.all_ready === true && failed.length === 0) {
    return {
      ready: true,
      reason:
        "Required constraints, RLS states, policies, and private bucket settings were verified in the database.",
    };
  }

  return {
    ready: false,
    reason: failed.length
      ? `Database checks failed: ${failed.join(", ")}.`
      : "Database policy and constraint checks are not complete.",
  };
}

async function verifySchemaRequirement(
  requirement: (typeof schemaRequirements)[number],
  query: PromiseLike<{ error: { code?: string | null } | null }>,
) {
  const { error } = await query;
  return schemaErrorCheck(requirement, error);
}

export async function inspectHomepageImageReadiness(
  admin: SupabaseClient = createAdminClient(),
): Promise<{ checks: HomepageReadinessCheck[]; ready: boolean; schemaReady: boolean }> {
  const schemaChecks = await Promise.all([
    verifySchemaRequirement(
      schemaRequirements[0],
      admin.from("homepage_images").select("id,storage_path,original_filename,mime_type,file_size_bytes,sector,alt_text,caption,classification_confidence,classification_reasoning,classification_uncertain,classification_status,classification_error,is_enabled,display_order,created_by,created_at,updated_at,classified_at").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[1],
      admin.from("homepage_images").select("title,description,classification_method,classification_provider,classification_model,classification_attempt_id").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[2],
      admin.from("homepage_images").select("usage_rights_confirmed,usage_rights_confirmed_at,usage_rights_confirmed_by,classification_suitable,classification_privacy_flags,classification_safety_flags,publication_method,publication_decision_at,publication_decision_by,publication_decision_reason").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[3],
      admin.from("homepage_image_settings").select("id,automatic_publication_enabled,confidence_threshold,updated_at,updated_by").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[4],
      admin.from("homepage_image_sectors").select("sector,is_active,updated_at,updated_by").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[5],
      admin.from("homepage_image_classification_attempts").select("attempt_id,image_id,status,requested_by,provider,model,confidence,sector,suitable,privacy_flags,safety_flags,reasoning,decision_reason,error_code,created_at,started_at,finished_at").limit(0),
    ),
    verifySchemaRequirement(
      schemaRequirements[6],
      admin.from("homepage_image_events").select("id,image_id,attempt_id,event_type,actor_id,details,created_at").limit(0),
    ),
  ]);

  const { data: buckets, error: bucketError } = await admin.storage.listBuckets();
  const bucket = (buckets ?? []).find(
    (item) => item.id === "homepage-images" || item.name === "homepage-images",
  );
  const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];
  const bucketReady =
    !bucketError &&
    bucket?.public === false &&
    bucket.file_size_limit === 10 * 1024 * 1024 &&
    Array.isArray(bucket.allowed_mime_types) &&
    bucket.allowed_mime_types.length === allowedMimeTypes.length &&
    allowedMimeTypes.every((mimeType) =>
      bucket.allowed_mime_types?.includes(mimeType),
    );

  const bucketCheck: HomepageReadinessCheck = bucketError
    ? {
        key: "private-bucket",
        label: "Private Storage bucket",
        status: "unverified",
        detail: "Supabase Storage configuration could not be inspected.",
        action:
          "Verify the service-side Storage connection and inspect the bucket in the intended Supabase project.",
      }
    : !bucket
      ? {
          key: "private-bucket",
          label: "Private Storage bucket",
          status: "missing",
          detail: "The homepage-images bucket is not present.",
          action:
            "Apply the base homepage image migration after approval, then refresh this page.",
        }
      : bucketReady
        ? {
            key: "private-bucket",
            label: "Private Storage bucket",
            status: "ready",
            detail:
              "The bucket is private and has the expected 10 MiB JPEG, PNG, and WebP limits.",
            action: "No action required.",
          }
        : {
            key: "private-bucket",
            label: "Private Storage bucket",
            status: "misconfigured",
            detail:
              "The bucket exists, but its privacy, size limit, or allowed MIME types differ from the required configuration.",
            action:
              "Review the bucket settings manually; do not make a production permission or bucket change without approval.",
          };

  const { data: policyData, error: policyError } = await admin.rpc(
    "check_homepage_image_storage_readiness",
  );
  const policyResult = policyError
    ? null
    : policyCheckResult(policyData);
  const policyCheck: HomepageReadinessCheck = policyError
    ? {
        key: "rls-and-constraints",
        label: "RLS, policies, and database constraints",
        status: "unverified",
        detail:
          "The project does not expose the restricted readiness check, so live policies and constraints cannot be confirmed.",
        action:
          "Review and apply the approved publication-safety migration, then recheck this item. Never infer policy readiness from a successful service-role query.",
      }
    : {
        key: "rls-and-constraints",
        label: "RLS, policies, and database constraints",
        status: policyResult?.ready ? "ready" : "misconfigured",
        detail:
          policyResult?.reason || "Database policy checks returned no result.",
        action: policyResult?.ready
          ? "No action required."
          : "Review the failed database checks in the approved migration and Supabase project.",
      };

  const proxyCheck: HomepageReadinessCheck = {
    key: "private-image-proxy",
    label: "Private image delivery",
    status: "ready",
    detail:
      "The application proxy checks administrator access or all public image eligibility fields before downloading from private Storage.",
    action: "Public visitors receive image bytes only; classification metadata is not returned.",
  };

  const checks = [...schemaChecks, bucketCheck, policyCheck, proxyCheck];
  const schemaReady = schemaChecks.every((check) => check.status === "ready");
  return {
    checks,
    schemaReady,
    ready: checks.every((check) => check.status === "ready"),
  };
}
