import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { canTransitionPublication } from "@/lib/content/publication-workflow.mjs";

export type PublicationReviewResult = {
  id: string;
  status: "in_review";
  alreadySubmitted: boolean;
};

/** Apply the existing draft -> in_review transition with a conditional update. */
export async function submitDraftToEditorialReview(
  client: SupabaseClient,
  publicationId: string,
): Promise<PublicationReviewResult> {
  const { data: current, error: readError } = await client
    .from("publications")
    .select("id,status")
    .eq("id", publicationId)
    .maybeSingle();

  if (readError || !current) {
    throw new Error("The publication could not be read for editorial submission.");
  }
  if (current.status === "in_review") {
    return { id: current.id, status: "in_review", alreadySubmitted: true };
  }
  if (!canTransitionPublication(current.status, "in_review")) {
    throw new Error("Only a draft publication can enter editorial review.");
  }

  const { data: submitted, error } = await client
    .from("publications")
    .update({ status: "in_review" })
    .eq("id", publicationId)
    .eq("status", "draft")
    .select("id,status")
    .maybeSingle();

  if (error) {
    throw new Error("The publication could not be submitted for editorial review.");
  }
  if (submitted?.status === "in_review") {
    return { id: submitted.id, status: "in_review", alreadySubmitted: false };
  }

  // A retry or concurrent human action may have completed the same transition.
  const { data: latest, error: latestError } = await client
    .from("publications")
    .select("id,status")
    .eq("id", publicationId)
    .maybeSingle();
  if (!latestError && latest?.status === "in_review") {
    return { id: latest.id, status: "in_review", alreadySubmitted: true };
  }
  throw new Error("Publication status changed before editorial submission.");
}
