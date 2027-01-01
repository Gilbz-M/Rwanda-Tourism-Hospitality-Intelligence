import test from "node:test";
import assert from "node:assert/strict";
import {
  detectHomepageImageMime,
  sanitizeHomepageImage,
  validateHomepageUploadBatch,
} from "../lib/homepage-images/upload-validation.mjs";
import sharp from "sharp";

test("detects supported JPEG, PNG, and WebP signatures", () => {
  assert.equal(detectHomepageImageMime(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg", 12), "image/jpeg");
  assert.equal(detectHomepageImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png", 12), "image/png");
  assert.equal(detectHomepageImageMime(new TextEncoder().encode("RIFF1234WEBP"), "image/webp", 12), "image/webp");
});

test("rejects MIME spoofing, unknown formats, and out-of-range image sizes", () => {
  assert.throws(() => detectHomepageImageMime(new Uint8Array([0xff, 0xd8, 0xff]), "image/png", 12), /mismatched image format/);
  assert.throws(() => detectHomepageImageMime(new Uint8Array([1, 2, 3]), "image/jpeg", 12), /mismatched image format/);
  assert.throws(() => detectHomepageImageMime(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg", 10 * 1024 * 1024 + 1), /between 1 byte and 10 MB/);
});

test("enforces upload batch count and aggregate size limits", () => {
  assert.doesNotThrow(() => validateHomepageUploadBatch(2, 20 * 1024 * 1024));
  assert.throws(() => validateHomepageUploadBatch(0, 0), /at least one image/);
  assert.throws(() => validateHomepageUploadBatch(3, 100), /at most two images/);
  assert.throws(() => validateHomepageUploadBatch(1, 20 * 1024 * 1024 + 1), /cannot exceed 20 MB/);
});

test("sanitizes a valid image by re-encoding and removing EXIF metadata", async () => {
  const source = await sharp({ create: { width: 8, height: 6, channels: 3, background: "#417755" } })
    .jpeg().withMetadata().toBuffer();
  const result = await sanitizeHomepageImage(new Uint8Array(source), "image/jpeg");
  const metadata = await sharp(result.bytes).metadata();
  assert.equal(result.mimeType, "image/jpeg");
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, 8);
  assert.equal(metadata.height, 6);
  assert.equal(metadata.exif, undefined);
});

test("rejects signed but undecodable image payloads", async () => {
  await assert.rejects(
    sanitizeHomepageImage(new Uint8Array([0xff, 0xd8, 0xff, 0, 1]), "image/jpeg"),
  );
});
