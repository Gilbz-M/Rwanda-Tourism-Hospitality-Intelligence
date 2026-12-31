"use client";

export default function DeleteHomepageImageButton({
  retryCleanup = false,
}: {
  retryCleanup?: boolean;
}) {
  return (
    <button
      type="submit"
      className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50"
      onClick={(event) => {
        const message = retryCleanup
          ? "Retry deleting this already-hidden image file?"
          : "Delete this homepage image and its stored file?";
        if (!window.confirm(message)) {
          event.preventDefault();
        }
      }}
    >
      {retryCleanup ? "Retry file deletion" : "Delete image"}
    </button>
  );
}
