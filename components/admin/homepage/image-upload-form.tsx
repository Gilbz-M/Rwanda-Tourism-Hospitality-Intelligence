"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { uploadHomepageImages } from "@/app/admin/homepage/actions";
import {
  initialHomepageUploadState,
  type HomepageSector,
} from "@/lib/homepage-images/types";

const maxFileBytes = 10 * 1024 * 1024;
const maxBatchBytes = 20 * 1024 * 1024;
const acceptedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

type Preview = { file: File; url: string };

export default function HomepageImageUploadForm({
  activeSectors,
  ready,
  unavailableReason,
}: {
  activeSectors: HomepageSector[];
  ready: boolean;
  unavailableReason?: string;
}) {
  const [state, formAction, pending] = useActionState(
    uploadHomepageImages,
    initialHomepageUploadState,
  );
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [localError, setLocalError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(
    () => () => {
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrlsRef.current = [];
    },
    [],
  );

  function replaceSelection(files: File[]) {
    setLocalError("");
    const rejectSelection = (message: string) => {
      if (inputRef.current) inputRef.current.value = "";
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrlsRef.current = [];
      setPreviews([]);
      setLocalError(message);
    };
    if (files.length > 2) {
      rejectSelection("Choose no more than two photographs per upload.");
      return;
    }
    if (files.some((file) => !acceptedMimeTypes.has(file.type))) {
      rejectSelection("Use JPEG, PNG, or WebP photographs only.");
      return;
    }
    if (files.some((file) => file.size < 1 || file.size > maxFileBytes)) {
      rejectSelection("Each photograph must be larger than 0 bytes and no more than 10 MB.");
      return;
    }
    if (files.reduce((total, file) => total + file.size, 0) > maxBatchBytes) {
      rejectSelection("The selected photographs cannot exceed 20 MB combined.");
      return;
    }
    previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const next = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    previewUrlsRef.current = next.map(({ url }) => url);
    setPreviews(next);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files);
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    if (inputRef.current) inputRef.current.files = transfer.files;
    replaceSelection(files);
  }

  function clearSelection() {
    if (inputRef.current) inputRef.current.value = "";
    previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrlsRef.current = [];
    setPreviews([]);
    setLocalError("");
  }

  return (
    <section
      id="upload-photographs"
      className="scroll-mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
      aria-labelledby="homepage-upload-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="homepage-upload-heading"
            className="text-xl font-semibold text-gray-900"
          >
            Upload photographs
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
            Select up to two rights-confirmed images. AI classification runs in
            the background; a queued or processing image will not be available
            to visitors until it passes the publication checks.
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
          JPEG · PNG · WebP · 10 MB each
        </span>
      </div>

      <form action={formAction} className="mt-5 space-y-4">
        {!ready && (
          <p
            role="status"
            className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            Uploads are safely disabled until storage readiness is verified.
            {unavailableReason ? ` ${unavailableReason}` : ""}
          </p>
        )}
        {ready && activeSectors.length === 0 && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            Uploads are unavailable because all homepage sectors are inactive. Activate at least one sector before uploading.
          </p>
        )}
        <label
          htmlFor="homepage-image-files"
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-800 ${
            isDragging
              ? "border-emerald-700 bg-emerald-50"
              : "border-gray-300 bg-gray-50 hover:border-emerald-600 hover:bg-emerald-50/50"
          }`}
        >
          <input
            ref={inputRef}
            id="homepage-image-files"
            className="sr-only"
            type="file"
            name="images"
            accept="image/jpeg,image/png,image/webp"
            multiple
            required
            disabled={pending}
            onChange={(event) =>
              replaceSelection(Array.from(event.currentTarget.files ?? []))
            }
          />
          <span className="text-sm font-semibold text-gray-900">
            Drop photographs here or browse files
          </span>
          <span className="mt-1 text-xs text-gray-600">
            Two files maximum; 20 MB combined. Images are validated and
            re-encoded on the server before private storage.
          </span>
        </label>

        {previews.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2" aria-label="Selected image previews">
            {previews.map(({ file, url }) => (
              <article
                key={`${file.name}-${file.lastModified}`}
                className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-200 p-3"
              >
                <Image
                  src={url}
                  alt={`Preview of ${file.name}`}
                  width={96}
                  height={72}
                  unoptimized
                  className="h-[4.5rem] w-24 shrink-0 rounded-lg bg-gray-100 object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">
                    {file.name}
                  </p>
                  <p className="text-xs text-gray-600">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB · {file.type}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-medium text-gray-800">
              Sector
            </span>
            <select
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              name="sector"
              defaultValue=""
              disabled={pending}
            >
              <option value="">Classify automatically with AI</option>
              {activeSectors.map((sector) => (
                <option key={sector} value={sector}>
                  {sector[0].toUpperCase() + sector.slice(1)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-500">
              Manual sector assignments remain hidden until an administrator
              separately enables them.
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm leading-5 text-amber-950 sm:mt-6">
            <input
              className="mt-1 size-4 shrink-0 accent-emerald-800"
              type="checkbox"
              name="rights_confirmed"
              value="yes"
              required
              disabled={pending}
            />
            <span>
              I confirm I have the rights or permission to use every selected
              photograph publicly.
            </span>
          </label>
        </div>

        {(localError || state.message) && (
          <div
            role={localError || state.items.some((item) => item.status === "failed") ? "alert" : "status"}
            className={`rounded-lg px-4 py-3 text-sm ${
              localError || state.items.some((item) => item.status === "failed")
                ? "bg-red-50 text-red-900"
                : "bg-emerald-50 text-emerald-900"
            }`}
          >
            {localError || state.message}
          </div>
        )}

        {state.items.length > 0 && (
          <ul className="space-y-2" aria-label="Individual upload results">
            {state.items.map((item, index) => (
              <li
                key={`${item.fileName}-${index}`}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  item.status === "uploaded"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                    : "border-red-200 bg-red-50 text-red-950"
                }`}
              >
                <span className="font-semibold">{item.fileName}:</span>{" "}
                {item.message}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending || !ready || previews.length === 0 || !activeSectors.length}
            className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            {pending ? "Uploading photographs…" : "Upload photographs"}
          </button>
          {previews.length > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              disabled={pending}
              className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Clear selection
            </button>
          )}
          {pending && (
            <div className="min-w-48 flex-1">
              <progress
                className="h-2 w-full accent-emerald-800"
                aria-label="Upload is in progress"
              />
              <span className="sr-only">
                Uploading each selected photograph and recording its result.
              </span>
            </div>
          )}
        </div>
      </form>
    </section>
  );
}
