"use client";

import { useActionState, useState } from "react";
import PublicationEditor from "@/components/admin/content/publication-editor";
import type { PublicationFormAction, PublicationFormState } from "@/app/admin/content/actions";

export type PublicationFormValues = {
  id?: string;
  title: string;
  category: string;
  topicId: string;
  excerpt: string;
  content: string;
  seoTitle: string;
  seoDescription: string;
  status?: string;
};

const inputClass = "w-full rounded-lg border border-[#cdd7ce] bg-white px-3.5 py-3 text-sm text-[#24372d] outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15";
const labelClass = "mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#526359]";

export default function PublicationForm({
  action,
  initial,
  topics,
  mode,
  previewVisuals,
}: {
  action: PublicationFormAction;
  initial: PublicationFormValues;
  topics: Array<{ id: string; name: string }>;
  mode: "create" | "edit";
  previewVisuals?: Array<{
    id: string;
    image_url: string;
    alt_text: string;
    caption: string | null;
    attribution_text: string;
    license_name: string;
    status?: string;
  }>;
}) {
  const [formState, formAction, pending] = useActionState<PublicationFormState, FormData>(
    action,
    { error: "" },
  );
  const [values, setValues] = useState(initial);
  const set = <K extends keyof PublicationFormValues>(key: K, value: PublicationFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  return (
    <form action={formAction} className="publication-form">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="publication-form__intro">
        <div>
          <p className="publication-form__eyebrow">{mode === "create" ? "NEW PUBLICATION" : "PUBLICATION EDITOR"}</p>
          <h2>{mode === "create" ? "Create a publication" : "Edit publication draft"}</h2>
          <p>Write visually. Formatting, links, tables and image credits are preserved when saved.</p>
        </div>
        {mode === "edit" && initial.status && (
          <span className={`publication-status publication-status--${initial.status}`}>
            {initial.status.replaceAll("_", " ")}
          </span>
        )}
      </div>

      {formState.error && (
        <div className="publication-form__error" role="alert" aria-live="assertive">
          {formState.error}
        </div>
      )}

      <div className="publication-form__grid">
        <label className="publication-form__field publication-form__field--wide">
          <span className={labelClass}>Article title *</span>
          <input name="title" required minLength={5} maxLength={250} value={values.title} onChange={(event) => set("title", event.target.value)} className={inputClass} placeholder="Enter a clear research headline" />
          <small>5–250 characters.</small>
        </label>

        <label className="publication-form__field">
          <span className={labelClass}>Primary field *</span>
          <select name="category" required value={values.category} onChange={(event) => set("category", event.target.value)} className={inputClass}>
            <option value="">Select a field</option>
            <option value="tourism">Tourism</option>
            <option value="hospitality">Hospitality</option>
            <option value="aviation">Aviation</option>
          </select>
        </label>

        <label className="publication-form__field">
          <span className={labelClass}>Research topic</span>
          <select name="topic_id" value={values.topicId} onChange={(event) => set("topicId", event.target.value)} className={inputClass}>
            <option value="">No topic assigned</option>
            {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
          </select>
        </label>

        {mode === "create" && (
          <label className="publication-form__field">
            <span className={labelClass}>Save action</span>
            <select name="status" value={values.status ?? "draft"} onChange={(event) => set("status", event.target.value as "draft" | "in_review")} className={inputClass}>
              <option value="draft">Save as draft</option>
              <option value="in_review">Submit for editorial review</option>
            </select>
            <small>Review submission is a human action. It does not publish the article.</small>
          </label>
        )}

        <label className="publication-form__field publication-form__field--wide">
          <span className={labelClass}>Executive summary</span>
          <textarea name="excerpt" rows={3} maxLength={1000} value={values.excerpt} onChange={(event) => set("excerpt", event.target.value)} className={inputClass} placeholder="Briefly describe the research and its central finding." />
          <small>Up to 1,000 characters.</small>
        </label>

        <div className="publication-form__field publication-form__field--wide">
          <label htmlFor="publication-editor-content" className={labelClass}>Article content *</label>
          <input id="publication-editor-content" type="hidden" name="content" value={values.content} />
          <PublicationEditor
            value={values.content}
            onChange={(content) => set("content", content)}
            invalid={Boolean(formState.error)}
            previewDetails={{
              title: values.title,
              category: values.category,
              excerpt: values.excerpt,
              seoTitle: values.seoTitle,
              seoDescription: values.seoDescription,
            }}
            previewVisuals={(previewVisuals ?? []).filter((visual) => visual.status === "approved")}
          />
          <small>At least 50 readable characters. Existing Markdown drafts open as formatted content.</small>
        </div>

        <label className="publication-form__field">
          <span className={labelClass}>SEO title</span>
          <input name="seo_title" maxLength={250} value={values.seoTitle} onChange={(event) => set("seoTitle", event.target.value)} className={inputClass} />
        </label>
        <label className="publication-form__field">
          <span className={labelClass}>SEO description</span>
          <textarea name="seo_description" maxLength={1000} rows={2} value={values.seoDescription} onChange={(event) => set("seoDescription", event.target.value)} className={inputClass} />
        </label>
      </div>

      <div className="publication-form__footer">
        <p>Saving keeps this work in the human editorial workflow.</p>
        <button type="submit" disabled={pending} className="publication-form__submit">
          {pending ? "Saving…" : mode === "create" ? "Save publication" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
