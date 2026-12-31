"use client";

import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TableKit } from "@tiptap/extension-table";
import Underline from "@tiptap/extension-underline";
import { mergeAttributes } from "@tiptap/core";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState } from "react";

const PublicationImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-caption"),
        renderHTML: (attributes) =>
          attributes.caption ? { "data-caption": attributes.caption } : {},
      },
      attribution: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-attribution"),
        renderHTML: (attributes) =>
          attributes.attribution
            ? { "data-attribution": attributes.attribution }
            : {},
      },
      license: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-license"),
        renderHTML: (attributes) =>
          attributes.license ? { "data-license": attributes.license } : {},
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: "figure[data-publication-image]",
        getAttrs: (element) => {
          const figure = element as HTMLElement;
          const image = figure.querySelector("img");
          if (!image?.getAttribute("src")) return false;
          return {
            src: image.getAttribute("src"),
            alt: image.getAttribute("alt") ?? "",
            title: image.getAttribute("title"),
            caption: figure.getAttribute("data-caption"),
            attribution: figure.getAttribute("data-attribution"),
            license: figure.getAttribute("data-license"),
          };
        },
      },
      { tag: "img[src]" },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const imageAttributes = { ...HTMLAttributes };
    const caption = imageAttributes.caption ?? imageAttributes["data-caption"];
    const attribution = imageAttributes.attribution ?? imageAttributes["data-attribution"];
    const license = imageAttributes.license ?? imageAttributes["data-license"];
    delete imageAttributes.caption;
    delete imageAttributes.attribution;
    delete imageAttributes.license;
    delete imageAttributes["data-caption"];
    delete imageAttributes["data-attribution"];
    delete imageAttributes["data-license"];
    const safeCaption = typeof caption === "string" ? caption : "";
    const safeAttribution = typeof attribution === "string" ? attribution : "";
    const safeLicense = typeof license === "string" ? license : "";
    const captionLine = [safeCaption, safeAttribution, safeLicense]
      .filter(Boolean)
      .join(" · ");

    return [
      "figure",
      {
        "data-publication-image": "true",
        ...(safeCaption ? { "data-caption": safeCaption } : {}),
        ...(safeAttribution ? { "data-attribution": safeAttribution } : {}),
        ...(safeLicense ? { "data-license": safeLicense } : {}),
      },
      ["img", mergeAttributes(this.options.HTMLAttributes, imageAttributes)],
      ...(captionLine ? [["figcaption", {}, captionLine]] : []),
    ];
  },
});

const extensions = [
  StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
  Underline,
  Link.configure({
    openOnClick: false,
    autolink: true,
    HTMLAttributes: { rel: "noopener noreferrer nofollow" },
  }),
  PublicationImage.configure({ inline: false, allowBase64: false }),
  TableKit.configure({
    table: { resizable: false },
  }),
];

function ToolbarButton({
  editor,
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  editor: Editor | null;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={!editor || disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`publication-editor__tool${active ? " is-active" : ""}`}
    >
      {children}
    </button>
  );
}

function isWebUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export default function PublicationEditor({
  value,
  onChange,
  invalid = false,
  previewDetails,
  previewVisuals = [],
}: {
  value: string;
  onChange: (html: string) => void;
  invalid?: boolean;
  previewDetails: {
    title: string;
    category: string;
    excerpt: string;
    seoTitle: string;
    seoDescription: string;
  };
  previewVisuals?: Array<{
    id: string;
    image_url: string;
    alt_text: string;
    caption: string | null;
    attribution_text: string;
    license_name: string;
  }>;
}) {
  const [preview, setPreview] = useState(false);
  const [imageDialog, setImageDialog] = useState(false);
  const [imageError, setImageError] = useState("");
  const [image, setImage] = useState({
    src: "",
    alt: "",
    caption: "",
    attribution: "",
    license: "",
  });

  const editor = useEditor({
    extensions,
    content: value,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: "publication-prose",
        "aria-label": "Publication article content",
        "data-placeholder": "Write the article. Use the toolbar for headings, lists, links, tables and attributed images.",
      },
    },
    onUpdate: ({ editor: currentEditor }) => onChange(currentEditor.getHTML()),
  });

  useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  function addLink() {
    if (!editor) return;
    const currentHref = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL (https://, http://, or mailto:)", currentHref ?? "https://");
    if (url === null) return;
    if (!url.trim()) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    try {
      const parsed = new URL(url.trim());
      if (!["http:", "https:", "mailto:"].includes(parsed.protocol)) {
        throw new Error("Unsupported protocol");
      }
    } catch {
      window.alert("Enter a valid http, https, or mailto link.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  function insertImage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImageError("");
    if (!isWebUrl(image.src.trim())) {
      setImageError("Use a valid http or https image URL.");
      return;
    }
    if (image.alt.trim().length < 5) {
      setImageError("Describe the image in alt text (at least 5 characters).");
      return;
    }
    if (!image.attribution.trim() || !image.license.trim()) {
      setImageError("Attribution and license are required for publication images.");
      return;
    }

    editor?.chain().focus().insertContent({
      type: "image",
      attrs: {
        src: image.src.trim(),
        alt: image.alt.trim(),
        caption: image.caption.trim() || null,
        attribution: image.attribution.trim(),
        license: image.license.trim(),
      },
    }).run();
    setImage({ src: "", alt: "", caption: "", attribution: "", license: "" });
    setImageDialog(false);
  }

  return (
    <div className={`publication-editor${invalid ? " is-invalid" : ""}`}>
      <div className="publication-editor__topline">
        <p>Visual article editor</p>
        <div className="publication-editor__top-actions">
          <ToolbarButton editor={editor} label="Undo" onClick={() => editor?.chain().focus().undo().run()}>↶</ToolbarButton>
          <ToolbarButton editor={editor} label="Redo" onClick={() => editor?.chain().focus().redo().run()}>↷</ToolbarButton>
          <button type="button" className="publication-editor__preview-toggle" onClick={() => setPreview((current) => !current)}>
            {preview ? "Continue editing" : "Preview article"}
          </button>
        </div>
      </div>

      {!preview && (
        <div className="publication-editor__toolbar" role="toolbar" aria-label="Article formatting">
          <ToolbarButton editor={editor} label="Paragraph" active={Boolean(editor?.isActive("paragraph"))} onClick={() => editor?.chain().focus().setParagraph().run()}>¶</ToolbarButton>
          <ToolbarButton editor={editor} label="Heading 2" active={Boolean(editor?.isActive("heading", { level: 2 }))} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H2</ToolbarButton>
          <ToolbarButton editor={editor} label="Heading 3" active={Boolean(editor?.isActive("heading", { level: 3 }))} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>H3</ToolbarButton>
          <span className="publication-editor__divider" />
          <ToolbarButton editor={editor} label="Bold" active={Boolean(editor?.isActive("bold"))} onClick={() => editor?.chain().focus().toggleBold().run()}><strong>B</strong></ToolbarButton>
          <ToolbarButton editor={editor} label="Italic" active={Boolean(editor?.isActive("italic"))} onClick={() => editor?.chain().focus().toggleItalic().run()}><em>I</em></ToolbarButton>
          <ToolbarButton editor={editor} label="Underline" active={Boolean(editor?.isActive("underline"))} onClick={() => editor?.chain().focus().toggleUnderline().run()}><span className="underline">U</span></ToolbarButton>
          <ToolbarButton editor={editor} label="Strikethrough" active={Boolean(editor?.isActive("strike"))} onClick={() => editor?.chain().focus().toggleStrike().run()}><s>S</s></ToolbarButton>
          <span className="publication-editor__divider" />
          <ToolbarButton editor={editor} label="Bulleted list" active={Boolean(editor?.isActive("bulletList"))} onClick={() => editor?.chain().focus().toggleBulletList().run()}>• List</ToolbarButton>
          <ToolbarButton editor={editor} label="Numbered list" active={Boolean(editor?.isActive("orderedList"))} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1. List</ToolbarButton>
          <ToolbarButton editor={editor} label="Block quote" active={Boolean(editor?.isActive("blockquote"))} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>❝</ToolbarButton>
          <span className="publication-editor__divider" />
          <ToolbarButton editor={editor} label="Insert table" onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>▦ Table</ToolbarButton>
          <ToolbarButton editor={editor} label="Insert image" onClick={() => { setImageError(""); setImageDialog(true); }}>▧ Image</ToolbarButton>
          <ToolbarButton editor={editor} label="Add or edit link" active={Boolean(editor?.isActive("link"))} onClick={addLink}>↗ Link</ToolbarButton>
          <span className="publication-editor__divider" />
          <ToolbarButton editor={editor} label="Clear formatting" onClick={() => editor?.chain().focus().clearNodes().unsetAllMarks().run()}>Clear</ToolbarButton>
        </div>
      )}

      {preview ? (
        <div className="publication-editor__preview-wrap">
          <article className="publication-preview" aria-label="Publication preview">
            <p className="publication-editor__preview-category">{previewDetails.category || "Research publication"} · Draft preview</p>
            <h1>{previewDetails.title || "Article title"}</h1>
            {previewDetails.excerpt && <p className="publication-editor__preview-excerpt">{previewDetails.excerpt}</p>}
            <div className="publication-content" dangerouslySetInnerHTML={{ __html: editor?.getHTML() ?? "" }} />
            {previewVisuals.map((visual) => (
              <figure key={visual.id} className="my-8 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={visual.image_url} alt={visual.alt_text} className="mx-auto h-auto max-w-full rounded-md" />
                <figcaption>{[visual.caption, visual.attribution_text, visual.license_name].filter(Boolean).join(" · ")}</figcaption>
              </figure>
            ))}
          </article>
          <section className="publication-editor__seo-preview" aria-label="Search result preview">
            <p>SEARCH RESULT PREVIEW</p>
            <h2>{previewDetails.seoTitle || previewDetails.title || "SEO title"}</h2>
            <div>{previewDetails.seoDescription || previewDetails.excerpt || "Add an SEO description or executive summary to preview the search snippet."}</div>
          </section>
        </div>
      ) : (
        <EditorContent editor={editor} />
      )}

      {imageDialog && (
        <div className="publication-editor__dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImageDialog(false); }}>
          <form className="publication-editor__image-dialog" onSubmit={insertImage} role="dialog" aria-modal="true" aria-labelledby="publication-image-dialog-heading">
            <div className="publication-editor__dialog-heading">
              <div>
                <p>IMAGE DETAILS</p>
                <h3 id="publication-image-dialog-heading">Insert attributed image</h3>
              </div>
              <button type="button" aria-label="Close image dialog" onClick={() => setImageDialog(false)}>×</button>
            </div>
            <label>Image URL<input autoFocus type="url" required value={image.src} onChange={(event) => setImage({ ...image, src: event.target.value })} placeholder="https://…" /></label>
            <label>Alt text<input required minLength={5} value={image.alt} onChange={(event) => setImage({ ...image, alt: event.target.value })} placeholder="Describe what is visible" /></label>
            <label>Caption (optional)<input value={image.caption} onChange={(event) => setImage({ ...image, caption: event.target.value })} /></label>
            <div className="publication-editor__dialog-row">
              <label>Attribution<input required value={image.attribution} onChange={(event) => setImage({ ...image, attribution: event.target.value })} placeholder="Creator or source" /></label>
              <label>License<input required value={image.license} onChange={(event) => setImage({ ...image, license: event.target.value })} placeholder="e.g. CC BY 4.0" /></label>
            </div>
            {imageError && <p className="publication-editor__error" role="alert">{imageError}</p>}
            <p className="publication-editor__help">Use an image you are authorized to publish. The article will display the supplied attribution and license.</p>
            <div className="publication-editor__dialog-actions">
              <button type="button" onClick={() => setImageDialog(false)}>Cancel</button>
              <button type="submit">Insert image</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
