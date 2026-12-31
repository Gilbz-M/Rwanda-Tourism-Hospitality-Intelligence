
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readJsonBody } from "@/lib/http/read-json-body";
import { isTrustedMutationOrigin } from "@/lib/http/same-origin";
import {
  chatWithZeus,
  executeConfirmedZeusAction,
  getZeusSnapshot,
  type ZeusChatMessage,
  type ZeusProposedAction,
} from "@/lib/ai/zeus";

const ZEUS_ROOM_ID = "87f28300-033a-44a0-937b-d5b9dc0eba1e";

async function requireAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  const {
    data: isSuperAdmin,
    error: authorizationError,
  } = await supabase.rpc("is_super_admin");

  if (authorizationError || isSuperAdmin !== true) {
    return {
      error: NextResponse.json(
        { error: "Super Administrator access required." },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export async function GET() {
  await connection();

  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const snapshot = await getZeusSnapshot();

    return NextResponse.json({
      success: true,
      snapshot,
    });
  } catch (error) {
    console.error("[ZEUS GET] Unexpected failure.", error instanceof Error ? error.name : "UnknownError");

    return NextResponse.json(
      {
        error: "Could not load Zeus operational snapshot.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  await connection();

  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  if (!isTrustedMutationOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const parsed = await readJsonBody(request, 64 * 1024);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.message },
      { status: parsed.status }
    );
  }
  if (
    typeof parsed.value !== "object" ||
    parsed.value === null ||
    Array.isArray(parsed.value)
  ) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  const body = parsed.value as {
    message?: unknown;
    confirmedAction?: unknown;
  };

  try {
    if (
      body.confirmedAction &&
      typeof body.confirmedAction === "object"
    ) {
      const action = body.confirmedAction as ZeusProposedAction;

      const result = await executeConfirmedZeusAction(
        action,
        auth.user.id
      );

      const snapshot = await getZeusSnapshot();

      return NextResponse.json({
        success: result.success,
        executedAction: result,
        snapshot,
      });
    }

    const message =
      typeof body.message === "string"
        ? body.message.trim()
        : "";

    if (!message || message.length > 3000) {
      return NextResponse.json(
        { error: "Enter a message between 1 and 3,000 characters." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const [{ data: storedMessages, error: historyError }, snapshot] =
      await Promise.all([
        admin
          .from("ai_collaboration_messages")
          .select("sender_type,content")
          .eq("room_id", ZEUS_ROOM_ID)
          .order("sequence_number", { ascending: false })
          .limit(10),
        getZeusSnapshot(),
      ]);

    if (historyError) {
      throw new Error(`Could not load persistent Zeus context: ${historyError.message}`);
    }

    const history: ZeusChatMessage[] = (storedMessages ?? [])
      .reverse()
      .map((item) => {
        const sender = String(item.sender_type || "system");
        const label = sender === "super_admin"
          ? "SUPER ADMIN"
          : sender === "zeus"
            ? "ZEUS"
            : sender === "agent"
              ? "SPECIALIST AGENT"
              : "SYSTEM RECORD";
        return {
          role: sender === "super_admin" ? "user" : "assistant",
          content: `[${label}] ${String(item.content || "").slice(0, 2000)}`,
        };
      });

    const { error: userMessageError } = await admin.rpc(
      "append_ai_collaboration_message",
      {
        p_room_id: ZEUS_ROOM_ID,
        p_cycle_id: null,
        p_sender_type: "super_admin",
        p_sender_agent_id: null,
        p_content: message,
        p_metadata: {
          source: "zeus_chat_api",
          actorUserId: auth.user.id,
        },
      }
    );
    if (userMessageError) {
      throw new Error(`Could not persist your Zeus message: ${userMessageError.message}`);
    }

    const response = await chatWithZeus({
      message,
      history,
      snapshot,
    });

    // Persist Zeus's actual AI response with the correct sender identity.
    let persistenceWarning: string | null = null;

    try {
      const admin = createAdminClient();

      const { error: saveError } = await admin.rpc(
        "append_ai_collaboration_message",
        {
          p_room_id: ZEUS_ROOM_ID,
          p_cycle_id: null,
          p_sender_type: "zeus",
          p_sender_agent_id: null,
          p_content: response.reply,
          p_metadata: {
            source: "zeus_chat_api",
            actorUserId: auth.user.id,
            provider: response.provider,
            model: response.model,
            proposedAction: response.proposedAction ?? null,
          },
        }
      );

      if (saveError) throw saveError;
    } catch (saveError) {
      console.error("[ZEUS MESSAGE PERSISTENCE] Save failed.", saveError instanceof Error ? saveError.name : "UnknownError");
      persistenceWarning =
        "Zeus replied, but his response could not be saved to the Command Room.";
    }

    return NextResponse.json({
      success: true,
      reply: response.reply,
      proposedAction: response.proposedAction,
      provider: response.provider,
      model: response.model,
      snapshot,
      persistenceWarning,
    });
  } catch (error) {
    console.error("[ZEUS POST] Unexpected failure.", error instanceof Error ? error.name : "UnknownError");

    return NextResponse.json(
      {
        success: false,
        error: "Zeus encountered an unexpected error. Please retry or inspect server logs.",
      },
      { status: 500 }
    );
  }
}
