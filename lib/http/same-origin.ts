/**
 * Defense-in-depth CSRF check for cookie-authenticated mutation endpoints.
 * Browsers send Origin on POST/PATCH requests; Fetch Metadata covers browsers
 * that omit it. Non-browser callers without either header remain compatible.
 */
export function isTrustedMutationOrigin(request: Request): boolean {
  const requestOrigin = new URL(request.url).origin;
  const origin = request.headers.get("origin");

  if (origin !== null) {
    if (origin === "null") return false;
    try {
      return new URL(origin).origin === requestOrigin;
    } catch {
      return false;
    }
  }

  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}
