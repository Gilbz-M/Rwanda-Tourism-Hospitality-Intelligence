import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const supportedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return new NextResponse(null, { status: 404 });
  }

  const userClient = await createClient();
  const {
    data: { user },
  } = await userClient.auth.getUser();

  let isAdmin = false;
  if (user) {
    const { data: profile } = await userClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    isAdmin = profile?.role === "admin";
  }

  const admin = createAdminClient();
  const { data: image, error: imageError } = await admin
    .from("homepage_images")
    .select("storage_path,mime_type,classification_status,is_enabled")
    .eq("id", id)
    .maybeSingle();

  if (imageError) {
    console.error("[HOMEPAGE IMAGES] Image metadata lookup failed.", {
      imageId: id,
      code: imageError.code,
    });
    return new NextResponse(null, { status: 503 });
  }

  if (
    !image ||
    (!isAdmin &&
      (image.classification_status !== "classified" || !image.is_enabled)) ||
    !supportedMimeTypes.has(image.mime_type)
  ) {
    return new NextResponse(null, { status: 404 });
  }

  const { data: file, error: fileError } = await admin.storage
    .from("homepage-images")
    .download(image.storage_path);

  if (fileError || !file) {
    console.error("[HOMEPAGE IMAGES] Private image object could not be loaded.", {
      imageId: id,
    });
    return new NextResponse(null, { status: 503 });
  }

  if (file.type !== image.mime_type || file.size > 10 * 1024 * 1024) {
    console.error("[HOMEPAGE IMAGES] Stored image failed content validation.", {
      imageId: id,
    });
    return new NextResponse(null, { status: 415 });
  }

  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": image.mime_type,
      "Content-Length": String(file.size),
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
