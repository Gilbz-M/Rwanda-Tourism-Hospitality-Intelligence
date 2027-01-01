import sharp from "sharp";

const maxFileSize = 10 * 1024 * 1024;
const maxBatchSize = 20 * 1024 * 1024;

/** Validate upload limits and image signatures, not only browser MIME claims. */
export function detectHomepageImageMime(bytes, declaredMime, fileSize) {
  if (!Number.isInteger(fileSize) || fileSize < 1 || fileSize > maxFileSize) {
    throw new Error("Each image must be between 1 byte and 10 MB.");
  }

  let detected = null;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = "image/jpeg";
  } else if (
    bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 &&
    bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d &&
    bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    detected = "image/png";
  } else if (
    bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    detected = "image/webp";
  }

  if (!detected || declaredMime !== detected) {
    throw new Error("Unsupported or mismatched image format. Use a valid JPEG, PNG or WebP image.");
  }
  return detected;
}

export function validateHomepageUploadBatch(fileCount, totalBytes) {
  if (!Number.isInteger(fileCount) || fileCount < 1) {
    throw new Error("Choose at least one image to upload.");
  }
  if (fileCount > 2) {
    throw new Error("Upload at most two images at a time.");
  }
  if (!Number.isSafeInteger(totalBytes) || totalBytes > maxBatchSize) {
    throw new Error("The combined upload size cannot exceed 20 MB.");
  }
}

/** Decode and re-encode accepted formats so metadata such as EXIF is stripped. */
export async function sanitizeHomepageImage(input, expectedMime) {
  if (!(input instanceof Uint8Array) || input.length < 1 || input.length > maxFileSize) {
    throw new Error("The image bytes are outside the permitted size limit.");
  }
  const detected = detectHomepageImageMime(input, expectedMime, input.length);
  if (detected !== expectedMime) throw new Error("The image format does not match its validated type.");

  const pipeline = sharp(input, { failOn: "error", limitInputPixels: 40_000_000, animated: false });
  const metadata = await pipeline.metadata();
  if (!metadata.width || !metadata.height || metadata.width < 1 || metadata.height < 1 || metadata.pages > 1) {
    throw new Error("Use a single-frame image with valid dimensions.");
  }
  if (metadata.format !== (expectedMime === "image/jpeg" ? "jpeg" : expectedMime.slice(6))) {
    throw new Error("The decoded image format does not match its file signature.");
  }

  let output;
  if (expectedMime === "image/jpeg") output = await pipeline.rotate().jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  else if (expectedMime === "image/png") output = await pipeline.rotate().png({ compressionLevel: 9 }).toBuffer();
  else output = await pipeline.rotate().webp({ quality: 88 }).toBuffer();
  if (output.length < 1 || output.length > maxFileSize) {
    throw new Error("The sanitized image exceeds the 10 MB storage limit.");
  }
  return { bytes: output, mimeType: expectedMime, width: metadata.width, height: metadata.height };
}
