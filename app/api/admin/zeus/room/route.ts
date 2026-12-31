
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readJsonBody } from "@/lib/http/read-json-body";
import { isTrustedMutationOrigin } from "@/lib/http/same-origin";

const ROOM_ID = "87f28300-033a-44a0-937b-d5b9dc0eba1e";
const MAX_MESSAGE_LENGTH = 3000;
const MAX_HISTORY = 200;

async function requireSuperAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: NextResponse.json(
        { success: false, error: "Authentication required." },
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
        { success: false, error: "Super Administrator access required." },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export async function GET() {
  await connection();

  const auth = await requireSuperAdmin();
  if ("error" in auth) return auth.error;

  try {
    const admin = createAdminClient();

    const { data: room, error: roomError } = await admin
      .from("ai_collaboration_rooms")
      .select("id,name,slug,status")
      .eq("id", ROOM_ID)
      .eq("status", "active")
      .maybeSingle();

    if (roomError) throw roomError;

    if (!room) {
      return NextResponse.json(
        { success: false, error: "The Zeus Command Room is unavailable." },
        { status: 404 }
      );
    }

    const { data, error } = await admin
      .from("ai_collaboration_messages")
      .select(
        "id,room_id,cycle_id,sender_type,sender_agent_id,content,sequence_number,metadata,created_at"
      )
      .eq("room_id", ROOM_ID)
      .order("sequence_number", { ascending: false })
      .limit(MAX_HISTORY);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      room,
      messages: (data ?? []).reverse(),
    });
  } catch (error) {
    console.error("[ZEUS ROOM GET] Unexpected failure.", error instanceof Error ? error.name : "UnknownError");

    return NextResponse.json(
      {
        success: false,
        error: "Could not load Command Room messages.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  await connection();

  const auth = await requireSuperAdmin();
  if ("error" in auth) return auth.error;
  if (!isTrustedMutationOrigin(request)) {
    return NextResponse.json({ success: false, error: "Cross-origin request blocked." }, { status: 403 });
  }

  const parsed = await readJsonBody(request, 16 * 1024);
  if (!parsed.ok) {
    return NextResponse.json(
      { success: false, error: parsed.message },
      { status: parsed.status }
    );
  }
  if (typeof parsed.value !== "object" || parsed.value === null || Array.isArray(parsed.value)) {
    return NextResponse.json(
      { success: false, error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }
  const body = parsed.value as { content?: unknown };

  const content =
    typeof body.content === "string" ? body.content.trim() : "";

  if (!content || content.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      {
        success: false,
        error: `Message must contain between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
      },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();

    const { data, error } = await admin.rpc(
      "append_ai_collaboration_message",
      {
        p_room_id: ROOM_ID,
        p_cycle_id: null,
        p_sender_type: "super_admin",
        p_sender_agent_id: null,
        p_content: content,
        p_metadata: {
          actorUserId: auth.user.id,
          source: "zeus_command_console",
        },
      }
    );

    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: data,
    });
  } catch (error) {
    console.error("[ZEUS ROOM POST] Unexpected failure.", error instanceof Error ? error.name : "UnknownError");

    return NextResponse.json(
      {
        success: false,
        error: "Could not save the Command Room message.",
      },
      { status: 500 }
    );
  }
}
