import test from "node:test";
import assert from "node:assert/strict";
import {
  escapePublicationText,
  normalizePublicationContent,
  publicationImagesHaveRequiredAttribution,
  publicationTextLength,
  safePublicationUrl,
  sanitizePublicationHtml,
} from "../lib/content/publication-html.ts";

test("converts legacy Markdown into formatted editor HTML", () => {
  const html = normalizePublicationContent("# Findings\n\n**Key point** and _context_.\n\n- First\n- Second");
  assert.match(html, /<h2>Findings<\/h2>/);
  assert.match(html, /<strong>Key point<\/strong>/);
  assert.match(html, /<em>context<\/em>\./);
  assert.match(html, /<ul>/);
  assert.doesNotMatch(html, /(^|\s)#|\*\*/);
});

test("sanitizes executable markup and unsafe links while retaining article structure", () => {
  const html = sanitizePublicationHtml(
    '<h2 onclick="run()">Safe</h2><script>steal()</script><p><a href="javascript:alert(1)">link</a><img src="https://images.example/test.jpg" alt="Lake" onerror="run()"></p>',
  );
  assert.match(html, /<h2>Safe<\/h2>/);
  assert.doesNotMatch(html, /script|onclick|onerror|javascript:/i);
  assert.match(html, /<img src="https:\/\/images\.example\/test\.jpg" alt="Lake"\s*\/>/);
});

test("retains attributed figure metadata and strips executable image attributes", () => {
  const html = sanitizePublicationHtml(
    '<figure data-publication-image="true" data-caption="Lake" data-attribution="RDB" data-license="CC BY 4.0"><img src="https://images.example/lake.jpg" alt="A lake" onload="run()"/><figcaption>Lake · RDB · CC BY 4.0</figcaption></figure>',
  );
  assert.match(html, /data-attribution="RDB"/);
  assert.match(html, /data-license="CC BY 4\.0"/);
  assert.doesNotMatch(html, /onload/);
  assert.equal(publicationImagesHaveRequiredAttribution(html), true);
});

test("requires attribution metadata and descriptive alt text for every image", () => {
  assert.equal(publicationImagesHaveRequiredAttribution('<figure data-publication-image="true" data-attribution="RDB" data-license="CC BY 4.0"><img src="https://images.example/a.jpg" alt="A lake beside the hills"></figure>'), true);
  assert.equal(publicationImagesHaveRequiredAttribution('<p><img src="https://images.example/a.jpg" alt="Lake"></p>'), false);
  assert.equal(publicationImagesHaveRequiredAttribution('<figure data-publication-image="true" data-attribution="RDB"><img src="https://images.example/a.jpg" alt="A lake beside the hills"></figure>'), false);
});

test("counts readable text and safely escapes AI evidence text", () => {
  assert.equal(publicationTextLength("<p>Research <strong>draft</strong></p>"), 14);
  assert.equal(escapePublicationText('<img src=x onerror="x">'), "&lt;img src=x onerror=&quot;x&quot;&gt;");
});

test("only permits web and mail links", () => {
  assert.equal(safePublicationUrl("https://example.org/source"), true);
  assert.equal(safePublicationUrl("mailto:editor@example.org"), true);
  assert.equal(safePublicationUrl("javascript:alert(1)"), false);
});
