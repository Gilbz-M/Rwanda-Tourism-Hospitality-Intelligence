import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

const ALLOWED_TAGS = [
  "p",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "a",
  "figure",
  "figcaption",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "hr",
  "br",
  "pre",
  "code",
];

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "target", "rel", "title"],
    img: ["src", "alt", "title", "width", "height"],
    figure: [
      "data-publication-image",
      "data-caption",
      "data-attribution",
      "data-license",
    ],
    figcaption: [],
    th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: {
    img: ["http", "https"],
  },
  allowProtocolRelative: false,
  transformTags: {
    h1: () => ({ tagName: "h2", attribs: {} }),
    a: (_tagName, attributes) => ({
      tagName: "a",
      attribs: {
        ...attributes,
        ...(attributes.target === "_blank"
          ? { rel: "noopener noreferrer nofollow" }
          : {}),
      },
    }),
  },
};

const HTML_TAG_PATTERN = /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|strong|b|em|i|u|s|del|a|figure|figcaption|img|table|thead|tbody|tfoot|tr|th|td|hr|br|pre|code)\b[^>]*>/i;

export function sanitizePublicationHtml(input: string): string {
  return sanitizeHtml(input, SANITIZE_OPTIONS);
}

/** Convert legacy Markdown and AI output into safe editor-ready HTML. */
export function normalizePublicationContent(input: string | null | undefined): string {
  const content = input?.trim() ?? "";
  if (!content) return "";

  const html = HTML_TAG_PATTERN.test(content)
    ? content
    : marked.parse(content, { gfm: true, async: false });

  return sanitizePublicationHtml(html);
}

export function publicationTextLength(html: string): number {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/gi, " ")
    .trim().length;
}

export function publicationImagesHaveRequiredAttribution(html: string): boolean {
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  if (images.length === 0) return true;

  const figures = [...html.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/gi)];
  const figureImages = figures.flatMap((figure) => figure[2].match(/<img\b[^>]*>/gi) ?? []);
  if (figureImages.length !== images.length) return false;

  const hasAttribute = (tag: string, name: string) => {
    const match = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(tag);
    return Boolean(match?.[1]?.trim());
  };

  return figures.every(([block, attributes, contents]) => {
    if (!hasAttribute(block, "data-publication-image")) return false;
    const image = (contents.match(/<img\b[^>]*>/i) ?? [""])[0];
    return hasAttribute(image, "alt") &&
      hasAttribute(attributes, "data-attribution") &&
      hasAttribute(attributes, "data-license");
  });
}

export function escapePublicationText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function safePublicationUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:";
  } catch {
    return false;
  }
}

export function safePublicationImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
