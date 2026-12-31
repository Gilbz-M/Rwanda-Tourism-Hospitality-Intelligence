"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireSuperAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: isSuperAdmin, error: permissionError } =
    await supabase.rpc("is_super_admin");
  if (permissionError || isSuperAdmin !== true) redirect("/login");

  return { supabase, user };
}

export async function createModel(formData: FormData) {
  const { supabase, user } = await requireSuperAdmin();

  const provider = String(formData.get("provider") || "");
  const displayName = String(formData.get("display_name") || "").trim();
  const modelName = String(formData.get("model_name") || "").trim();
  const accessMode = provider === "ollama" ? "local" : "api";
  const priority = Number(formData.get("priority") || 100);
  const maxTokens = Number(formData.get("max_tokens") || 4000);

  if (!["google", "openai", "anthropic", "ollama"].includes(provider)) {
    throw new Error("Invalid AI provider.");
  }

  if (displayName.length < 2 || displayName.length > 100 || modelName.length < 1 || modelName.length > 150) {
    throw new Error("Display name must be 2–100 characters and model ID 1–150 characters.");
  }

  if (!Number.isInteger(priority) || priority < 1 || priority > 1000) {
    throw new Error("Priority must be between 1 and 1000.");
  }

  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 32000) {
    throw new Error("Maximum tokens must be between 100 and 32000.");
  }

  const { error } = await supabase.from("ai_model_configs").insert({
    provider,
    display_name: displayName,
    model_name: modelName,
    access_mode: accessMode,
    priority,
    max_tokens: maxTokens,
    is_enabled: false,
    created_by: user.id,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/models");
  redirect("/admin/agents/models?success=Model%20registered");
}

export async function toggleModel(formData: FormData) {
  const { supabase } = await requireSuperAdmin();

  const id = String(formData.get("id") || "");
  const rawEnabled = String(formData.get("enabled") || "");
  if (rawEnabled !== "true" && rawEnabled !== "false") {
    throw new Error("Model enabled state is invalid.");
  }
  const enabled = rawEnabled === "true";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("A valid model ID is required.");
  }

  if (enabled) {
    const { data: model, error: modelError } = await supabase
      .from("ai_model_configs")
      .select("provider,access_mode")
      .eq("id", id)
      .maybeSingle();
    if (modelError || !model) throw new Error("The model configuration could not be found.");
    if (!["google", "openai", "anthropic", "ollama"].includes(model.provider)) {
      throw new Error("This model uses an unsupported provider.");
    }

    const expectedMode = model.provider === "ollama" ? "local" : "api";
    if (model.access_mode !== expectedMode) {
      throw new Error("The model connection mode does not match its provider.");
    }

    const admin = createAdminClient();
    const { data: credential, error: credentialError } = await admin
      .from("ai_provider_credentials")
      .select("connection_status,is_enabled")
      .eq("provider", model.provider)
      .maybeSingle();
    if (credentialError || !credential || credential.connection_status !== "connected" || !credential.is_enabled) {
      throw new Error("Test and enable this model's provider before enabling the model.");
    }
  }

  const { error } = await supabase
    .from("ai_model_configs")
    .update({ is_enabled: enabled })
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/models");
}

export async function deleteModel(formData: FormData) {
  const { supabase } = await requireSuperAdmin();

  const id = String(formData.get("id") || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("A valid model ID is required.");
  }

  const { error } = await supabase
    .from("ai_model_configs")
    .delete()
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/models");
}
