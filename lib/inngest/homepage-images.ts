import "server-only";

import { inngest } from "@/lib/inngest/client";
import { executeAiModel } from "@/lib/ai/runtime";
import {
  decideAutomaticHomepagePublication,
  parseHomepageImageClassification,
} from "@/lib/homepage-images/classification.mjs";
import { sanitizeHomepageImage } from "@/lib/homepage-images/upload-validation.mjs";
import { createAdminClient } from "@/lib/supabase/admin";

type HomepageImageEvent = { imageId: string; attemptId: string };
type PendingAttempt = { attempt_id: string; image_id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Durable queued attempts are periodically redispatched; stable event IDs and attempt CAS make it safe. */
export const dispatchQueuedHomepageImageClassifications = inngest.createFunction(
  {
    id: "dispatch-queued-homepage-image-classifications",
    name: "Dispatch Queued Homepage Image Classifications",
    triggers: [{ cron: "* * * * *" }],
    retries: 2,
    concurrency: { limit: 1, key: "event.name", scope: "fn" },
  },
  async ({ step }) => {
    const admin = createAdminClient();
    const pending = await step.run("load-queued-homepage-image-attempts", async () => {
      const { data, error } = await admin
        .from("homepage_image_classification_attempts")
        .select("attempt_id,image_id")
        .eq("status", "queued")
        .order("created_at", { ascending: true })
        .limit(20);
      if (error) throw new Error("Queued homepage classification attempts could not be loaded.");
      return (data ?? []) as PendingAttempt[];
    });
    let sent = 0;
    let skipped = 0;
    for (const item of pending) {
      if (!validUuid(item.attempt_id) || !validUuid(item.image_id)) { skipped++; continue; }
      try {
        await step.run(`dispatch-homepage-image-attempt-${item.attempt_id}`, async () => {
          await inngest.send({
            id: `homepage-image-${item.attempt_id}`,
            name: "homepage/image.uploaded",
            data: { imageId: item.image_id, attemptId: item.attempt_id },
          });
          return { sent: true };
        });
        sent++;
      } catch {
        // Leave the durable row queued; the next scheduled pass can deliver it.
        await admin.from("homepage_image_classification_attempts")
          .update({ error_code: "dispatch_retry_pending" })
          .eq("attempt_id", item.attempt_id).eq("status", "queued");
        skipped++;
      }
    }
    return { inspected: pending.length, sent, skipped };
  }
);

export const recoverStaleHomepageImageClassifications = inngest.createFunction(
  {
    id: "recover-stale-homepage-image-classifications",
    name: "Recover Stale Homepage Image Classifications",
    triggers: [{ cron: "*/5 * * * *" }],
    retries: 2,
    concurrency: { limit: 1, key: "event.name", scope: "fn" },
  },
  async ({ step }) => {
    const recovered = await step.run("recover-stale-homepage-image-attempts", async () => {
      const { data, error } = await createAdminClient().rpc(
        "recover_stale_homepage_image_attempts",
        {
          p_started_before: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
          p_limit: 50,
        },
      );
      if (error) {
        throw new Error("Stale homepage image attempts could not be recovered.");
      }
      return Number(data ?? 0);
    });
    return { recovered };
  },
);

export const classifyHomepageImage = inngest.createFunction(
  {
    id: "classify-homepage-image",
    name: "Classify Homepage Image",
    triggers: [{ event: "homepage/image.uploaded" }],
    retries: 3,
    idempotency: "event.data.attemptId",
    concurrency: { limit: 1, key: "event.data.imageId", scope: "fn" },
    onFailure: async ({ event, error }) => {
      const failedEvent = event.data.event as { data?: Partial<HomepageImageEvent> };
      const { imageId, attemptId } = failedEvent.data ?? {};
      if (!validUuid(imageId) || !validUuid(attemptId)) return;
      const admin = createAdminClient();
      const { data: image } = await admin.from("homepage_images")
        .select("id").eq("id", imageId).eq("classification_attempt_id", attemptId)
        .eq("classification_status", "processing").maybeSingle();
      if (!image) {
        await admin.from("homepage_image_classification_attempts")
          .update({ status: "superseded", finished_at: new Date().toISOString(), error_code: "attempt_superseded" })
          .eq("attempt_id", attemptId).eq("status", "processing");
        return;
      }
      const now = new Date().toISOString();
      const { data: changed, error: updateError } = await admin.from("homepage_images")
        .update({ classification_status: "failed", is_enabled: false,
          classification_error: "Vision classification failed after retries. Check the configured vision model, then retry.",
          publication_method: null, publication_decision_at: now,
          publication_decision_reason: "AI provider execution failed; the image remains private.", updated_at: now })
        .eq("id", imageId).eq("classification_attempt_id", attemptId)
        .eq("classification_status", "processing").select("id").maybeSingle();
      if (updateError) throw new Error("Could not save homepage image processing failure.");
      await admin.from("homepage_image_classification_attempts")
        .update({ status: changed ? "failed" : "superseded", finished_at: now,
          error_code: changed ? "provider_inference_failed" : "attempt_superseded" })
        .eq("attempt_id", attemptId).eq("status", "processing");
      if (changed) await admin.from("homepage_image_events").insert({
        image_id: imageId, attempt_id: attemptId, event_type: "classification_failed",
        details: { failureType: error.name || "provider_error" },
      });
    },
  },
  async ({ event, step }) => {
    const payload = event.data as Partial<HomepageImageEvent>;
    if (!validUuid(payload.imageId) || !validUuid(payload.attemptId)) {
      throw new Error("Homepage image event is missing valid identifiers.");
    }
    const imageId = payload.imageId;
    const attemptId = payload.attemptId;
    const admin = createAdminClient();

    const image = await step.run("claim-homepage-image-attempt", async () => {
      const { data: claimed, error: claimError } = await admin
        .from("homepage_image_classification_attempts")
        .update({ status: "processing", started_at: new Date().toISOString() })
        .eq("attempt_id", attemptId).eq("image_id", imageId)
        .in("status", ["queued", "processing"]).select("attempt_id").maybeSingle();
      if (claimError) throw new Error("Homepage classification attempt could not be claimed.");
      if (!claimed) return null;
      const { data, error } = await admin.from("homepage_images")
        .select("id,storage_path,mime_type,classification_status,classification_attempt_id,usage_rights_confirmed,replacement_for")
        .eq("id", imageId).eq("classification_attempt_id", attemptId).maybeSingle();
      if (error) throw new Error("Homepage image could not be loaded.");
      if (!data || data.classification_status === "deleted") {
        await admin.from("homepage_image_classification_attempts")
          .update({ status: "superseded", finished_at: new Date().toISOString(), error_code: "image_missing_or_deleted" })
          .eq("attempt_id", attemptId).eq("status", "processing");
        return null;
      }
      const { data: processing, error: statusError } = await admin.from("homepage_images")
        .update({ classification_status: "processing", classification_error: null, is_enabled: false, updated_at: new Date().toISOString() })
        .eq("id", imageId).eq("classification_attempt_id", attemptId)
        .in("classification_status", ["uploaded", "processing", "failed"]).select("id").maybeSingle();
      if (statusError) throw new Error("Homepage image processing status could not be updated.");
      if (!processing) {
        await admin.from("homepage_image_classification_attempts")
          .update({ status: "superseded", finished_at: new Date().toISOString(), error_code: "attempt_superseded" })
          .eq("attempt_id", attemptId).eq("status", "processing");
        return null;
      }
      return data;
    });
    if (!image) return { classified: false, reason: "stale_duplicate_or_deleted_attempt" };

    const analyzed = await step.run("analyze-homepage-image-with-gemini-vision", async () => {
      const { data: file, error } = await admin.storage.from("homepage-images").download(image.storage_path);
      if (error || !file) throw new Error("Private homepage image could not be loaded for classification.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (file.type !== image.mime_type) throw new Error("Stored image MIME type does not match its record.");
      const safeImage = await sanitizeHomepageImage(bytes, image.mime_type as "image/jpeg" | "image/png" | "image/webp");
      const result = await executeAiModel({
        systemPrompt: "Analyze one photograph for the Rwanda Tourism & Hospitality Intelligence homepage. Return only a JSON object with sector (tourism, hospitality, or aviation), confidence (0 to 1), title, description, caption, altText, suitable (boolean), privacyFlags (array), safetyFlags (array), and reasoning. Choose suitable=false for irrelevant, unusable, explicit, graphic, or otherwise inappropriate content. Add privacyFlags when a person, vehicle, document, screen, or location appears to expose identifying/private details. Add safetyFlags for potentially sensitive or harmful content. Never infer identity or sensitive traits. Confidence is model self-assessment and is only one eligibility check.",
        userPrompt: "Classify the attached photograph using only visible content. Check image quality and homepage suitability. Identify any privacy or safety concerns. Produce concise accessible metadata and valid JSON matching the required fields.",
        preferredProvider: "google",
        preferredModel: "gemini-3.5-flash-lite",
        image: { mimeType: safeImage.mimeType, base64: Buffer.from(safeImage.bytes).toString("base64") },
        temperature: 0.1,
        maxTokens: 900,
      });
      return { classification: parseHomepageImageClassification(result.output), provider: result.provider, model: result.model };
    });

    const settings = await step.run("load-homepage-publication-controls", async () => {
      const [{ data: config, error: settingsError }, { data: sectors, error: sectorError }] = await Promise.all([
        admin.from("homepage_image_settings").select("automatic_publication_enabled,confidence_threshold").eq("id", true).maybeSingle(),
        admin.from("homepage_image_sectors").select("sector").eq("is_active", true),
      ]);
      if (settingsError || sectorError) throw new Error("Homepage publication controls could not be loaded.");
      return { enabled: config?.automatic_publication_enabled === true,
        threshold: Number(config?.confidence_threshold ?? 0.85), activeSectors: (sectors ?? []).map((row) => row.sector) as string[] };
    });
    const decision = decideAutomaticHomepagePublication({
      classification: analyzed.classification,
      confidenceThreshold: settings.threshold,
      activeSectors: settings.activeSectors,
      rightsConfirmed: image.usage_rights_confirmed,
      automaticPublicationEnabled: settings.enabled,
      objectValid: true,
    });
    const result = analyzed.classification;
    const { data: committed, error: commitError } = await admin.rpc("complete_homepage_image_attempt", {
      p_attempt_id: attemptId,
      p_image_id: image.id,
      p_sector: result.sector,
      p_title: result.title,
      p_description: result.description,
      p_alt_text: result.altText,
      p_caption: result.caption,
      p_confidence: result.confidence,
      p_reasoning: result.reasoning,
      p_suitable: result.suitable,
      p_privacy_flags: result.privacyFlags as never[],
      p_safety_flags: result.safetyFlags as never[],
      p_provider: analyzed.provider,
      p_model: analyzed.model,
      p_publish: decision.eligible,
      p_decision_reason: decision.reason,
    });
    if (commitError) throw new Error("Homepage image result and publication decision could not be committed.");
    if (committed === "superseded") return { classified: false, reason: "attempt_superseded_before_commit" };
    if (committed === "committed_public" && image.replacement_for && validUuid(image.replacement_for)) {
      const now = new Date().toISOString();
      const { data: replaced, error: replaceError } = await admin.from("homepage_images")
        .update({
          is_enabled: false,
          publication_method: null,
          publication_decision_at: now,
          publication_decision_by: null,
          publication_decision_reason: "Replaced by a new photograph that passed all automatic publication checks.",
          updated_at: now,
        })
        .eq("id", image.replacement_for)
        .neq("classification_status", "deleted")
        .select("id")
        .maybeSingle();
      if (replaceError) throw new Error("New image was published, but the previous image could not be deactivated. Automatic replacement will retry.");
      if (replaced) {
        await admin.from("homepage_image_events").insert({
          image_id: image.replacement_for,
          attempt_id: attemptId,
          event_type: "image_replaced",
          details: { replacement_image_id: image.id },
        });
      }
    }
    return { imageId: image.id, attemptId, classified: true, automaticallyPublished: committed === "committed_public",
      sector: analyzed.classification.sector, confidence: analyzed.classification.confidence,
      reason: committed === "committed_public" ? decision.reason : "Publication controls changed at commit; the photograph remains private." };
  }
);
