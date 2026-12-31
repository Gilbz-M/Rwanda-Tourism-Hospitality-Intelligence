import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or Supabase server secret key environment variable."
    );
  }

  // Supabase's newer `sb_secret_` API keys are not JWTs and belong in the
  // `apikey` header, not as a Bearer token. Remove any SDK-generated
  // Authorization header for this key type. Legacy JWT service-role keys keep
  // their bearer header so the service_role database role is selected.
  const adminFetch: typeof fetch = (input, init) => {
    if (!serviceRoleKey.startsWith("sb_secret_")) {
      return fetch(input, init);
    }

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );
    headers.delete("Authorization");
    return fetch(input, { ...init, headers });
  };

  return createSupabaseClient(url, serviceRoleKey, {
    global: { fetch: adminFetch },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
