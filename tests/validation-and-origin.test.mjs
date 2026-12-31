import test from "node:test";
import assert from "node:assert/strict";
import { isValidOptionalIsoDate } from "../lib/validation/date.ts";
import { isTrustedMutationOrigin } from "../lib/http/same-origin.ts";

test("isValidOptionalIsoDate accepts empty, valid dates, and leap days", () => {
  assert.equal(isValidOptionalIsoDate(""), true);
  assert.equal(isValidOptionalIsoDate("2024-02-29"), true);
  assert.equal(isValidOptionalIsoDate("2026-12-29"), true);
});

test("isValidOptionalIsoDate rejects impossible calendar dates", () => {
  assert.equal(isValidOptionalIsoDate("2025-02-29"), false);
  assert.equal(isValidOptionalIsoDate("2026-04-31"), false);
  assert.equal(isValidOptionalIsoDate("not-a-date"), false);
});

test("isTrustedMutationOrigin allows same-origin and blocks cross-site/null", () => {
  const sameOriginReq = new Request("http://localhost:3000/api/admin/zeus", {
    method: "POST",
    headers: { origin: "http://localhost:3000" },
  });
  assert.equal(isTrustedMutationOrigin(sameOriginReq), true);

  const crossOriginReq = new Request("http://localhost:3000/api/admin/zeus", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  assert.equal(isTrustedMutationOrigin(crossOriginReq), false);

  const nullOriginReq = new Request("http://localhost:3000/api/admin/zeus", {
    method: "POST",
    headers: { origin: "null" },
  });
  assert.equal(isTrustedMutationOrigin(nullOriginReq), false);

  const crossSiteFetchMeta = new Request("http://localhost:3000/api/admin/zeus", {
    method: "POST",
    headers: { "sec-fetch-site": "cross-site" },
  });
  assert.equal(isTrustedMutationOrigin(crossSiteFetchMeta), false);
});
