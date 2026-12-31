import "server-only";

import { inngest } from "@/lib/inngest/client";
import { executeAiModel } from "@/lib/ai/runtime";
import { parseHomepageImageClassification } from "@/lib/homepage-images/classification.mjs";
import { createAdminClient } from "@/lib/supabase/admin";

type HomepageImageEvent = {
  imageId: string;
  attemptId: string;
};

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(value);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 500) : "Image processing failed.";
}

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
      const imageId = failedEvent.data?.imageId;
      if (!validUuid(imageId)) {
        console.error("[HOMEPAGE IMAGE] Failed event has an invalid image ID.");
        return;
      }

      const admin = createAdminClient();
      const { error: updateError } = await admin
        .from("homepage_images")
        .update({
          classification_status: "failed",
          classification_error: "Automatic classification failed after retries. Check the vision model connection and retry.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", imageId)
        .neq("classification_status", "deleted");

      if (updateError) {
        console.error("[HOMEPAGE IMAGE] Could not record terminal processing failure.", {
          imageId,
          error: errorText(updateError),
          failureType: error.name,
        });
        throw new Error("Could not save homepage image processing failure.");
      }

      console.error("[HOMEPAGE IMAGE] Automatic classification exhausted retries.", {
        imageId,
        failureType: error.name,
      });
    },
  },
  async ({ event, step }) => {
    const payload = event.data as Partial<HomepageImageEvent>;
    if (!validUuid(payload.imageId) || !validUuid(payload.attemptId)) {
      throw new Error("Homepage image event is missing valid identifiers.");
    }

    const admin = createAdminClient();
    const image = await step.run("load-homepage-image", async () => {
      const { data, error } = await admin
        .from("homepage_images")
        .select("id,storage_path,mime_type,classification_status")
        .eq("id", payload.imageId!)
        .maybeSingle();

      if (error || !data) {
        throw new Error("Homepage image could not be loaded.");
      }
      if (data.classification_status === "deleted") {
        return null;
      }
      if (data.classification_status === "classified") {
        return null;
      }

      const { error: updateError } = await admin
        .from("homepage_images")
        .update({
          classification_status: "processing",
          classification_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.id)
        .neq("classification_status", "deleted");

      if (updateError) {
        throw new Error("Homepage image processing status could not be updated.");
      }

      return data;
    });

    if (!image) {
      return { classified: false, reason: "already_classified_or_deleted" };
    }

    const classification = await step.run("analyze-homepage-image", async () => {
      const { data: file, error } = await admin.storage
        .from("homepage-images")
        .download(image.storage_path);

      if (error || !file) {
        throw new Error("Homepage image file could not be read from private storage.");
      }
      if (file.size < 1 || file.size > 10 * 1024 * 1024) {
        throw new Error("Homepage image file size is outside the permitted limit.");
      }
      if (file.type !== image.mime_type) {
        throw new Error("Homepage image content type does not match its stored metadata.");
      }

      const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      const result = await executeAiModel({
        systemPrompt:
          "You classify photographs for the Rwanda Tourism & Hospitality Intelligence homepage. Use only visible content. Choose exactly one sector from tourism, hospitality, or aviation. Do not infer identity, sensitive traits, or facts not visible in the image. Return only a JSON object with sector, confidence (number from 0 to 1), reasoning (one brief sentence explaining visible evidence), altText (concise accessible description), and caption (brief optional neutral caption or empty string).",
        userPrompt:
          "Analyze this photograph and return the required JSON classification. Select the most directly represented sector.",
        preferredProvider: "google",
        preferredModel: "gemini-3.5-flash-lite",
        image: {
          mimeType: image.mime_type as "image/jpeg" | "image/png" | "image/webp",
          base64,
        },
        temperature: 0.1,
        maxTokens: 500,
      });

      return parseHomepageImageClassification(result.output);
    });

    const savedImageId = await step.run("save-homepage-image-classification", async () => {
      const { data, error } = await admin
        .from("homepage_images")
        .update({
          sector: classification.sector,
          alt_text: classification.altText,
          caption: classification.caption,
          classification_confidence: classification.confidence,
          classification_reasoning: classification.reasoning,
          classification_uncertain: classification.uncertain,
          classification_status: "classified",
          classification_error: null,
          is_enabled: true,
          classified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", image.id)
        .neq("classification_status", "deleted")
        .select("id")
        .maybeSingle();

      if (error) {
        throw new Error("Homepage image classification could not be saved.");
      }
      if (!data) {
        const { data: current, error: statusError } = await admin
          .from("homepage_images")
          .select("classification_status")
          .eq("id", image.id)
          .maybeSingle();
        if (statusError) {
          throw new Error("Homepage image status could not be verified after classification.");
        }
        if (current?.classification_status === "deleted") {
          return null;
        }
        throw new Error("Homepage image classification could not be saved.");
      }
      return data.id;
    });

    if (!savedImageId) {
      return { classified: false, reason: "deleted_during_processing" };
    }

    return {
      classified: true,
      imageId: image.id,
      sector: classification.sector,
      uncertain: classification.uncertain,
    };
  }
);
