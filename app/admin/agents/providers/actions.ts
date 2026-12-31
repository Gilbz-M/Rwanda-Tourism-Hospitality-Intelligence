"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptSecret, decryptSecret } from "@/lib/ai/crypto";
import {
  testProviderConnection,
  type ProviderName,
} from "@/lib/ai/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireAdmin() {
  const userSupabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await userSupabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: isSuperAdmin, error: permissionError } =
    await userSupabase.rpc("is_super_admin");
  if (permissionError || isSuperAdmin !== true) redirect("/login");

  // This client is only created after the user's Super Admin role is verified.
  const adminSupabase = createAdminClient();

  return { userSupabase, adminSupabase, user };
}

function validateProvider(value: string): ProviderName {
  if (!["google", "openai", "anthropic", "ollama"].includes(value)) {
    throw new Error("Invalid AI provider.");
  }

  return value as ProviderName;
}

function validateEndpoint(provider: ProviderName, value: string) {
  if (!value) return null;

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid provider endpoint URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Endpoint must use HTTP or HTTPS.");
  }

  if (provider !== "ollama" && url.protocol !== "https:") {
    throw new Error("External AI provider endpoints must use HTTPS.");
  }

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname)
  ) {
    throw new Error("This endpoint is not allowed.");
  }

  return url.toString().replace(/\/$/, "");
}

export async function saveProviderCredentials(formData: FormData) {
  const { adminSupabase, user } = await requireAdmin();

  const provider = validateProvider(
    String(formData.get("provider") || "")
  );

  const apiKey = String(formData.get("api_key") || "").trim();
  const rawEndpoint = String(formData.get("endpoint_url") || "").trim();
  const endpointUrl = validateEndpoint(provider, rawEndpoint);

  let encryptedData: {
    encrypted: string;
    iv: string;
    authTag: string;
  } | null = null;

  if (provider !== "ollama" && apiKey) {
    if (apiKey.length < 10 || apiKey.length > 1000) {
      throw new Error("The API key length is invalid.");
    }

    encryptedData = encryptSecret(apiKey);
  }

  const { data: existing, error: readError } = await adminSupabase
    .from("ai_provider_credentials")
    .select("id, encrypted_api_key")
    .eq("provider", provider)
    .maybeSingle();

  if (readError) throw new Error(readError.message);

  if (
    provider !== "ollama" &&
    !encryptedData &&
    !existing?.encrypted_api_key
  ) {
    throw new Error("Enter an API key to configure this provider.");
  }

  const payload: Record<string, unknown> = {
    provider,
    endpoint_url: endpointUrl,
    connection_status: "configured",
    is_enabled: false,
    last_error: null,
    created_by: user.id,
  };

  if (encryptedData) {
    payload.encrypted_api_key = encryptedData.encrypted;
    payload.encryption_iv = encryptedData.iv;
    payload.encryption_auth_tag = encryptedData.authTag;
  }

  const { error } = await adminSupabase
    .from("ai_provider_credentials")
    .upsert(payload, { onConflict: "provider" });

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/providers");
  redirect("/admin/agents/providers?saved=1");
}

export async function checkProviderConnection(formData: FormData) {
  const { adminSupabase } = await requireAdmin();

  const provider = validateProvider(
    String(formData.get("provider") || "")
  );

  const { data: credential, error } = await adminSupabase
    .from("ai_provider_credentials")
    .select("*")
    .eq("provider", provider)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!credential) throw new Error("Configure this provider first.");

  let apiKey: string | null = null;

  if (provider !== "ollama") {
    if (
      !credential.encrypted_api_key ||
      !credential.encryption_iv ||
      !credential.encryption_auth_tag
    ) {
      throw new Error("No encrypted API key is configured.");
    }

    apiKey = decryptSecret(
      credential.encrypted_api_key,
      credential.encryption_iv,
      credential.encryption_auth_tag
    );
  }

  const result = await testProviderConnection(
    provider,
    apiKey,
    credential.endpoint_url
  );

  const { error: updateError } = await adminSupabase
    .from("ai_provider_credentials")
    .update({
      connection_status: result.success ? "connected" : "error",
      last_checked_at: new Date().toISOString(),
      last_error: result.success ? null : result.message,
      is_enabled: result.success ? credential.is_enabled : false,
    })
    .eq("provider", provider);

  if (updateError) throw new Error(updateError.message);

  revalidatePath("/admin/agents/providers");

  redirect(
    `/admin/agents/providers?${result.success ? "checked=1" : "failed=1"}`
  );
}

export async function toggleProvider(formData: FormData) {
  const { adminSupabase } = await requireAdmin();

  const provider = validateProvider(
    String(formData.get("provider") || "")
  );

  const enabled = String(formData.get("enabled") || "") === "true";

  const { data: credential, error: readError } = await adminSupabase
    .from("ai_provider_credentials")
    .select("connection_status")
    .eq("provider", provider)
    .maybeSingle();

  if (readError) throw new Error(readError.message);
  if (!credential) throw new Error("Provider is not configured.");

  if (enabled && credential.connection_status !== "connected") {
    throw new Error(
      "Test the provider connection successfully before enabling it."
    );
  }

  const { error } = await adminSupabase
    .from("ai_provider_credentials")
    .update({
      is_enabled: enabled,
      connection_status: enabled ? "connected" : "disabled",
    })
    .eq("provider", provider);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/providers");
}

export async function removeProvider(formData: FormData) {
  const { adminSupabase } = await requireAdmin();

  const provider = validateProvider(
    String(formData.get("provider") || "")
  );

  const { error } = await adminSupabase
    .from("ai_provider_credentials")
    .delete()
    .eq("provider", provider);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/agents/providers");
  redirect("/admin/agents/providers?removed=1");
}
