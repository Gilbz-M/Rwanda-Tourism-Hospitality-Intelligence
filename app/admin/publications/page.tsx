import { redirect } from "next/navigation";

// Keep the legacy URL working while Content Management remains the canonical route.
export default function AdminPublicationsRedirect() {
  redirect("/admin/content");
}
