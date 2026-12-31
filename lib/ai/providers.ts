
import "server-only";

export type ProviderName =
  | "google"
  | "openai"
  | "anthropic"
  | "ollama";

export type ProviderTestResult = {
  success: boolean;
  message: string;
};

function safeMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.slice(0, 1000);
  }

  return "Provider connection failed.";
}

async function getApiError(
  provider: string,
  response: Response,
  apiKey?: string | null
): Promise<string> {
  let body = "";

  try {
    body = await response.text();
  } catch {
    body = "The response body could not be read.";
  }

  // Prevent an API key from appearing in diagnostic output.
  if (apiKey) {
    body = body.split(apiKey).join("[REDACTED]");
  }

  body = body.replace(
    /AIza[0-9A-Za-z_-]{20,}/g,
    "[REDACTED]"
  );

  body = body.replace(
    /AQ[a-zA-Z0-9_-]{20,}/g,
    "[REDACTED]"
  );

  let detail = "";

  try {
    const parsed = JSON.parse(body);

    detail =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.error?.status ||
      body;
  } catch {
    detail = body;
  }

  detail = String(detail).trim().slice(0, 700);

  if (!detail) {
    detail = "No additional error details were returned.";
  }

  return `${provider} returned HTTP ${response.status}. ${detail}`;
}

export async function testProviderConnection(
  provider: ProviderName,
  apiKey: string | null,
  endpointUrl?: string | null
): Promise<ProviderTestResult> {
  try {
    if (provider === "google") {
      if (!apiKey) {
        throw new Error("Google API key is missing.");
      }

      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models",
        {
          method: "GET",
          headers: {
            "x-goog-api-key": apiKey,
          },
          signal: AbortSignal.timeout(20000),
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error(
          await getApiError("Google Gemini API", response, apiKey)
        );
      }

      return {
        success: true,
        message: "Google Gemini API connection verified.",
      };
    }

    if (provider === "openai") {
      if (!apiKey) {
        throw new Error("OpenAI API key is missing.");
      }

      const response = await fetch(
        "https://api.openai.com/v1/models",
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          signal: AbortSignal.timeout(20000),
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error(
          await getApiError("OpenAI API", response, apiKey)
        );
      }

      return {
        success: true,
        message: "OpenAI API connection verified.",
      };
    }

    if (provider === "anthropic") {
      if (!apiKey) {
        throw new Error("Anthropic API key is missing.");
      }

      const response = await fetch(
        "https://api.anthropic.com/v1/models",
        {
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          signal: AbortSignal.timeout(20000),
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error(
          await getApiError("Anthropic API", response, apiKey)
        );
      }

      return {
        success: true,
        message: "Anthropic API connection verified.",
      };
    }

    if (provider === "ollama") {
      const endpoint = (endpointUrl || "http://127.0.0.1:11434")
        .replace(/\/+$/, "");

      const parsed = new URL(endpoint);

      if (
        parsed.protocol !== "http:" &&
        parsed.protocol !== "https:"
      ) {
        throw new Error(
          "Ollama endpoint must use HTTP or HTTPS."
        );
      }

      if (
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "0.0.0.0"
      ) {
        throw new Error(
          "A server-side Ollama endpoint must be reachable from the application server. Localhost on Vercel is not your computer."
        );
      }

      const response = await fetch(`${endpoint}/api/tags`, {
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          await getApiError("Ollama", response)
        );
      }

      return {
        success: true,
        message: "Ollama endpoint connection verified.",
      };
    }

    throw new Error("Unsupported provider.");
  } catch (error) {
    return {
      success: false,
      message: safeMessage(error),
    };
  }
}
