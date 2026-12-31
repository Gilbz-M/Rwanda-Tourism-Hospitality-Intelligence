"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) throw new Error("Authentication required.");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    throw new Error("Administrator access required.");
  }

  return { supabase, user };
}

function getValue(formData: FormData, name: string) {
  return String(formData.get(name) || "").trim();
}

const SUPPORTED_PROVIDERS = new Set([
  "google",
  "openai",
  "anthropic",
  "ollama",
]);

async function providerExecutionReady(
  supabase: Awaited<ReturnType<typeof createClient>>,
  provider: string,
  modelName: string
): Promise<boolean> {
  if (!SUPPORTED_PROVIDERS.has(provider)) return false;

  const { data: models, error: modelError } = await supabase
    .from("ai_model_configs")
    .select("model_name")
    .eq("provider", provider)
    .eq("is_enabled", true);
  if (modelError) throw new Error("Could not verify enabled model configurations.");

  if (!models?.some((item) => !modelName || item.model_name === modelName)) {
    return false;
  }

  const admin = createAdminClient();
  const { data: credential, error: credentialError } = await admin
    .from("ai_provider_credentials")
    .select("connection_status,is_enabled")
    .eq("provider", provider)
    .maybeSingle();
  if (credentialError) throw new Error("Could not verify provider connection state.");

  return Boolean(
    credential?.is_enabled && credential.connection_status === "connected"
  );
}

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function createAgent(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const name = getValue(formData, "name");
  const description = getValue(formData, "description");
  const instructions = getValue(formData, "instructions");
  const department = getValue(formData, "department");
  const provider = getValue(formData, "model_provider");
  const model = getValue(formData, "model_name");
  const temperature = Number(getValue(formData, "temperature") || "0.3");
  const maxTokens = Number(getValue(formData, "max_tokens") || "4000");

  if (name.length < 2 || name.length > 120 || instructions.length < 10 || instructions.length > 8000) {
    throw new Error("Agent name must be 2–120 characters and instructions 10–8,000 characters.");
  }

  if (!SUPPORTED_PROVIDERS.has(provider)) {
    throw new Error("Choose a supported AI provider.");
  }

  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new Error("Temperature must be between 0 and 2.");
  }

  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 32000) {
    throw new Error("Maximum tokens must be between 100 and 32000.");
  }

  if (description.length > 500 || department.length > 80 || model.length > 150) {
    throw new Error("Description, department or model name exceeds its allowed length.");
  }

  const isReady = await providerExecutionReady(supabase, provider, model);

  const slug = `${makeSlug(name)}-${crypto.randomUUID().slice(0, 6)}`;

  const { error } = await supabase.from("ai_agents").insert({
    name,
    slug,
    description: description || null,
    instructions,
    department: department || "research",
    model_provider: provider || "openai",
    model_name: model || null,
    temperature,
    max_tokens: maxTokens,
    is_enabled: isReady,
    created_by: user.id,
  });

  if (error) throw new Error(`Could not create agent: ${error.message}`);

  revalidatePath("/admin/agents");
  redirect(`/admin/agents?created=${isReady ? "1" : "disabled"}`);
}

export async function updateAgent(formData: FormData) {
  const { supabase } = await requireAdmin();

  const id = getValue(formData, "id");
  const name = getValue(formData, "name");
  const description = getValue(formData, "description");
  const instructions = getValue(formData, "instructions");
  const department = getValue(formData, "department");
  const provider = getValue(formData, "model_provider");
  const model = getValue(formData, "model_name");
  const temperature = Number(getValue(formData, "temperature"));
  const maxTokens = Number(getValue(formData, "max_tokens"));

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("A valid agent ID is required.");
  }

  if (name.length < 2 || name.length > 120 || instructions.length < 10 || instructions.length > 8000) {
    throw new Error("Agent name must be 2–120 characters and instructions 10–8,000 characters.");
  }

  if (!SUPPORTED_PROVIDERS.has(provider)) {
    throw new Error("Choose a supported AI provider.");
  }

  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new Error("Temperature must be between 0 and 2.");
  }

  if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 32000) {
    throw new Error("Maximum tokens must be between 100 and 32000.");
  }

  if (description.length > 500 || department.length > 80 || model.length > 150) {
    throw new Error("Description, department or model name exceeds its allowed length.");
  }

  const { data: currentAgent, error: currentError } = await supabase
    .from("ai_agents")
    .select("is_enabled")
    .eq("id", id)
    .maybeSingle();
  if (currentError || !currentAgent) {
    throw new Error("The agent could not be found.");
  }

  const isReady = await providerExecutionReady(supabase, provider, model);
  const nextEnabled = Boolean(currentAgent.is_enabled && isReady);

  const { error } = await supabase
    .from("ai_agents")
    .update({
      name,
      description: description || null,
      instructions,
      department: department || "research",
      model_provider: provider || "openai",
      model_name: model || null,
      temperature,
      max_tokens: maxTokens,
      is_enabled: nextEnabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) throw new Error(`Could not update agent: ${error.message}`);

  revalidatePath("/admin/agents");
  redirect(`/admin/agents?updated=${currentAgent.is_enabled && !isReady ? "disabled" : "1"}`);
}

export async function toggleAgent(formData: FormData) {
  const { supabase } = await requireAdmin();

  const id = getValue(formData, "id");
  const rawEnabled = getValue(formData, "enabled");

  if (rawEnabled !== "true" && rawEnabled !== "false") {
    throw new Error("Agent enabled state is invalid.");
  }
  const enabled = rawEnabled === "true";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("A valid agent ID is required.");
  }

  if (enabled) {
    const { data: agent, error: readError } = await supabase
      .from("ai_agents")
      .select("model_provider,model_name")
      .eq("id", id)
      .maybeSingle();
    if (readError || !agent) throw new Error("The agent could not be found.");
    if (!(await providerExecutionReady(supabase, agent.model_provider, agent.model_name ?? ""))) {
      throw new Error("Configure, test and enable this agent's provider and model before enabling the agent.");
    }
  }

  const { error } = await supabase
    .from("ai_agents")
    .update({
      is_enabled: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) throw new Error(`Could not change agent status: ${error.message}`);

  revalidatePath("/admin/agents");
  redirect("/admin/agents?updated=1");
}

export async function createAgentTask(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const title = getValue(formData, "title");
  const agentId = getValue(formData, "agent_id");
  const taskType = getValue(formData, "task_type");
  const instructions = getValue(formData, "instructions");

  if (title.length < 5 || title.length > 240 || instructions.length < 10 || instructions.length > 8000 || !agentId) {
    throw new Error("Task title must be 5–240 characters, instructions 10–8,000 characters, and an agent is required.");
  }

  const allowedTypes = [
    "research",
    "analysis",
    "writing",
    "fact_checking",
    "data_analysis",
  ];

  if (!allowedTypes.includes(taskType)) {
    throw new Error("Invalid task type.");
  }

  const { data: agent, error: agentError } = await supabase
    .from("ai_agents")
    .select("id, is_enabled")
    .eq("id", agentId)
    .single();

  if (agentError || !agent || !agent.is_enabled) {
    throw new Error("Select an existing enabled agent.");
  }

  const { error } = await supabase.from("ai_agent_tasks").insert({
    agent_id: agentId,
    title,
    task_type: taskType,
    instructions,
    status: "draft",
    output_status: "draft",
    created_by: user.id,
  });

  if (error) throw new Error(`Could not create task: ${error.message}`);

  revalidatePath("/admin/agents");
  redirect("/admin/agents?task_created=1");
}
