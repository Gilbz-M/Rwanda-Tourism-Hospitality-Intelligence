
import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/ai/crypto";
import type { ProviderName } from "@/lib/ai/providers";

type ModelConfig = {
  id: string;
  provider: ProviderName;
  display_name: string;
  model_name: string;
  access_mode: "api" | "local";
  priority: number;
  max_tokens: number;
};

type ProviderCredential = {
  provider: ProviderName;
  endpoint_url: string | null;
  encrypted_api_key: string | null;
  encryption_iv: string | null;
  encryption_auth_tag: string | null;
  connection_status: string;
  is_enabled: boolean;
};

export type AiImageInput = {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
};

export type AiExecutionInput = {
  systemPrompt: string;
  userPrompt: string;
  image?: AiImageInput;
  taskId?: string;
  runId?: string;
  preferredProvider?: ProviderName;
  preferredModel?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type AiExecutionResult = {
  success: true;
  output: string;
  provider: ProviderName;
  model: string;
  modelConfigId: string;
  inputTokens: number;
  outputTokens: number;
  attemptedModels: string[];
};

type ProviderResponse = {
  output: string;
  inputTokens: number;
  outputTokens: number;
};

function supportsVerifiedImageInput(config: ModelConfig): boolean {
  return (
    config.provider === "google" &&
    config.model_name.replace(/^models\//, "") === "gemini-3.5-flash-lite"
  );
}

function getObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }

  return {};
}

function getNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.slice(0, 1000);
  }

  return "AI provider execution failed.";
}

function redactProviderError(value: string, apiKey?: string | null): string {
  let safe = value;
  if (apiKey) safe = safe.split(apiKey).join("[REDACTED]");
  return safe
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED]")
    .replace(/\bsk-ant-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED]")
    .slice(0, 800);
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error("AI execution was cancelled.");
  }
}

function normaliseEndpoint(value: string | null): string {
  if (!value) {
    throw new Error("This provider has no configured endpoint URL.");
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("The provider endpoint URL is invalid.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Provider endpoint must use HTTP or HTTPS.");
  }

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "0.0.0.0" ||
    url.hostname === "::1" ||
    url.hostname === "[::1]"
  ) {
    throw new Error("The configured provider endpoint is not permitted.");
  }

  return url.toString().replace(/\/+$/, "");
}

function getTimeoutMs(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 60000;
  }

  return Math.min(180000, Math.max(10000, Math.floor(value)));
}

async function providerRequest(
  config: ModelConfig,
  credential: ProviderCredential,
  input: AiExecutionInput
): Promise<ProviderResponse> {
  throwIfCancelled(input.signal);

  let apiKey: string | null = null;

  if (config.provider !== "ollama") {
    if (
      !credential.encrypted_api_key ||
      !credential.encryption_iv ||
      !credential.encryption_auth_tag
    ) {
      throw new Error("Provider credentials are incomplete.");
    }

    apiKey = decryptSecret(
      credential.encrypted_api_key,
      credential.encryption_iv,
      credential.encryption_auth_tag
    );
  }

  const temperature = Math.min(
    2,
    Math.max(0, input.temperature ?? 0.3)
  );

  const maxTokens = Math.min(
    32000,
    Math.max(100, Math.floor(input.maxTokens ?? config.max_tokens))
  );

  const model = config.model_name;

  let url: string;
  let headers: Record<string, string>;
  let body: Record<string, unknown>;

  if (config.provider === "openai") {
    url = "https://api.openai.com/v1/chat/completions";

    headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    body = {
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPrompt },
      ],
    };
  } else if (config.provider === "google") {
    const googleModel = model.replace(/^models\//, "");
    const userParts: Record<string, unknown>[] = [
      { text: input.userPrompt },
    ];

    if (input.image) {
      userParts.push({
        inlineData: {
          mimeType: input.image.mimeType,
          data: input.image.base64,
        },
      });
    }

    url =
      `https://generativelanguage.googleapis.com/v1beta/models/` +
      `${encodeURIComponent(googleModel)}:generateContent`;

    headers = {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey!,
    };

    body = {
      systemInstruction: {
        parts: [{ text: input.systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: userParts,
        },
      ],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    };
  } else if (config.provider === "anthropic") {
    url = "https://api.anthropic.com/v1/messages";

    headers = {
      "x-api-key": apiKey!,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    };

    body = {
      model,
      temperature,
      max_tokens: maxTokens,
      system: input.systemPrompt,
      messages: [
        { role: "user", content: input.userPrompt },
      ],
    };
  } else {
    const endpoint = normaliseEndpoint(credential.endpoint_url);

    url = `${endpoint}/api/chat`;

    headers = {
      "Content-Type": "application/json",
    };

    body = {
      model,
      stream: false,
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPrompt },
      ],
      options: {
        temperature,
        num_predict: maxTokens,
      },
    };
  }

  const timeoutSignal = AbortSignal.timeout(
    getTimeoutMs(input.timeoutMs)
  );

  const signal = input.signal
    ? AbortSignal.any([input.signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    throwIfCancelled(input.signal);

    if (signal.aborted) {
      throw new Error("AI provider request timed out.");
    }

    throw error;
  }

  throwIfCancelled(input.signal);

  const data = getObject(
    await response.json().catch(() => ({}))
  );

  throwIfCancelled(input.signal);

  if (!response.ok) {
    const providerError = getObject(data.error);

    const message =
      typeof providerError.message === "string"
        ? providerError.message
        : typeof data.message === "string"
          ? data.message
          : `Provider returned HTTP ${response.status}.`;

    throw new Error(redactProviderError(message, apiKey));
  }

  if (config.provider === "openai") {
    const choice = getObject(
      getObject(
        Array.isArray(data.choices) ? data.choices[0] : null
      ).message
    );

    const output =
      typeof choice.content === "string"
        ? choice.content
        : "";

    const usage = getObject(data.usage);

    return {
      output,
      inputTokens: getNumber(usage.prompt_tokens),
      outputTokens: getNumber(usage.completion_tokens),
    };
  }

  if (config.provider === "google") {
    const candidate = getObject(
      Array.isArray(data.candidates) ? data.candidates[0] : null
    );

    const content = getObject(candidate.content);

    const parts = Array.isArray(content.parts)
      ? content.parts
      : [];

    const output = parts
      .map((part: unknown) => getObject(part).text)
      .filter((part: unknown) => typeof part === "string")
      .join("\n");

    const usage = getObject(data.usageMetadata);

    return {
      output,
      inputTokens: getNumber(usage.promptTokenCount),
      outputTokens: getNumber(usage.candidatesTokenCount),
    };
  }

  if (config.provider === "anthropic") {
    const content = Array.isArray(data.content)
      ? data.content
      : [];

    const output = content
      .map((part: unknown) => getObject(part))
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .filter((part: unknown) => typeof part === "string")
      .join("\n");

    const usage = getObject(data.usage);

    return {
      output,
      inputTokens: getNumber(usage.input_tokens),
      outputTokens: getNumber(usage.output_tokens),
    };
  }

  const message = getObject(data.message);

  return {
    output:
      typeof message.content === "string"
        ? message.content
        : "",
    inputTokens: getNumber(data.prompt_eval_count),
    outputTokens: getNumber(data.eval_count),
  };
}

async function recordUsage(args: {
  provider: ProviderName;
  model: string;
  taskId?: string;
  runId?: string;
  inputTokens: number;
  outputTokens: number;
  status: "completed" | "failed";
  error?: string;
}) {
  try {
    const admin = createAdminClient();

    const { error } = await admin.from("ai_usage_logs").insert({
      provider: args.provider,
      model_name: args.model,
      task_id: args.taskId ?? null,
      run_id: args.runId ?? null,
      input_tokens: args.inputTokens,
      output_tokens: args.outputTokens,
      estimated_cost_usd: null,
      execution_status: args.status,
      error_message: args.error?.slice(0, 1000) ?? null,
    });

    if (error) {
      console.error("AI usage logging failed:", error.message);
    }
  } catch (error) {
    console.error(
      "AI usage logging failed:",
      getErrorMessage(error)
    );
  }
}

export async function executeAiModel(
  input: AiExecutionInput
): Promise<AiExecutionResult> {
  if (!input.systemPrompt.trim() || !input.userPrompt.trim()) {
    throw new Error("Both system and user prompts are required.");
  }

  throwIfCancelled(input.signal);

  const admin = createAdminClient();

  let query = admin
    .from("ai_model_configs")
    .select(
      "id, provider, display_name, model_name, access_mode, priority, max_tokens"
    )
    .eq("is_enabled", true)
    .order("priority", { ascending: true });

  if (input.preferredProvider) {
    query = query.eq("provider", input.preferredProvider);
  }

  if (input.preferredModel) {
    query = query.eq("model_name", input.preferredModel);
  }

  const { data: models, error: modelError } = await query;

  if (modelError) {
    throw new Error(
      `Could not load AI models: ${modelError.message}`
    );
  }

  if (!models?.length) {
    throw new Error(
      "No enabled AI models match this execution request."
    );
  }

  throwIfCancelled(input.signal);

  const { data: credentials, error: credentialError } = await admin
    .from("ai_provider_credentials")
    .select(
      "provider, endpoint_url, encrypted_api_key, encryption_iv, encryption_auth_tag, connection_status, is_enabled"
    )
    .eq("is_enabled", true)
    .eq("connection_status", "connected");

  if (credentialError) {
    throw new Error(
      "Could not securely load provider credentials."
    );
  }

  const credentialMap = new Map(
    (credentials ?? []).map((credential) => [
      credential.provider,
      credential as ProviderCredential,
    ])
  );

  const attemptedModels: string[] = [];
  const failures: string[] = [];

  for (const rawModel of models) {
    throwIfCancelled(input.signal);

    const config = rawModel as ModelConfig;

    if (input.image && !supportsVerifiedImageInput(config)) {
      failures.push(
        `${config.display_name}: image input is not enabled for this verified vision model.`
      );
      continue;
    }

    const credential = credentialMap.get(config.provider);

    if (!credential) {
      failures.push(
        `${config.display_name}: provider is not connected or enabled.`
      );
      continue;
    }

    if (
      config.provider === "ollama" &&
      config.access_mode !== "local"
    ) {
      failures.push(
        `${config.display_name}: Ollama must use local access mode.`
      );
      continue;
    }

    if (
      config.provider !== "ollama" &&
      config.access_mode !== "api"
    ) {
      failures.push(
        `${config.display_name}: this provider requires API access mode.`
      );
      continue;
    }

    attemptedModels.push(config.display_name);

    try {
      const result = await providerRequest(
        config,
        credential,
        input
      );

      throwIfCancelled(input.signal);

      if (!result.output.trim()) {
        throw new Error(
          "The provider returned an empty response."
        );
      }

      await recordUsage({
        provider: config.provider,
        model: config.model_name,
        taskId: input.taskId,
        runId: input.runId,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        status: "completed",
      });

      throwIfCancelled(input.signal);

      return {
        success: true,
        output: result.output,
        provider: config.provider,
        model: config.model_name,
        modelConfigId: config.id,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        attemptedModels,
      };
    } catch (error) {
      // A caller cancellation must never trigger model fallback.
      throwIfCancelled(input.signal);

      const message = redactProviderError(getErrorMessage(error));

      failures.push(
        `${config.display_name}: ${message}`
      );

      await recordUsage({
        provider: config.provider,
        model: config.model_name,
        taskId: input.taskId,
        runId: input.runId,
        inputTokens: 0,
        outputTokens: 0,
        status: "failed",
        error: message,
      });
    }
  }

  throwIfCancelled(input.signal);

  throw new Error(
    `All eligible AI models failed. ${failures.join(" | ")}`.slice(
      0,
      3000
    )
  );
}
