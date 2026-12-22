"use client";

import { useEffect, useState, type ClipboardEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { UploadAttachment, UploadLink } from "@/db/schema";

const NAME_STORAGE_KEY = "course_hub_display_name";

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizePastedImage(file: File, index: number): File {
  if (file.name && file.name !== "image.png") return file;
  const ext = file.type.split("/")[1] || "png";
  return new File([file], `screenshot-${Date.now()}-${index + 1}.${ext}`, {
    type: file.type || "image/png",
  });
}

export function UploadComposer({ unitId }: { unitId: string }) {
  const router = useRouter();
  const [authorName, setAuthorName] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [links, setLinks] = useState<UploadLink[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState("");
  const [skippedMessages, setSkippedMessages] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(NAME_STORAGE_KEY);
    if (saved) setAuthorName(saved);
  }, []);

  function appendFiles(incoming: File[]) {
    if (incoming.length === 0) return;
    setFiles((prev) => [...prev, ...incoming]);
  }

  function handlePaste(e: ClipboardEvent<HTMLFormElement>) {
    const pastedImages: File[] = [];
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          pastedImages.push(normalizePastedImage(file, pastedImages.length));
        }
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      appendFiles(pastedImages);
    }
  }

  function handleAddLink() {
    const label = linkLabel.trim();
    const url = linkUrl.trim();
    if (!label || !url) return;
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      setError("Links must start with http:// or https://");
      return;
    }
    setError("");
    setLinks((prev) => [...prev, { label, url }]);
    setLinkLabel("");
    setLinkUrl("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSkippedMessages([]);

    const cleanName = authorName.trim();
    if (cleanName.length < 2) {
      setError("Enter your name (at least 2 characters).");
      return;
    }

    const pendingLinks = [...links];
    if (linkLabel.trim() && linkUrl.trim()) {
      const url = linkUrl.trim();
      if (!url.startsWith("http://") && !url.startsWith("https://")) {
        setError("Links must start with http:// or https://");
        return;
      }
      pendingLinks.push({ label: linkLabel.trim(), url });
    }

    if (!bodyText.trim() && pendingLinks.length === 0 && files.length === 0) {
      setError("Add a note, a link, or at least one file.");
      return;
    }

    setSubmitting(true);
    window.localStorage.setItem(NAME_STORAGE_KEY, cleanName);

    try {
      const attachments: UploadAttachment[] = [];
      const skipped: string[] = [];

      for (const file of files) {
        const hash = await sha256Hex(file);
        const presignRes = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            unitId,
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            sha256: hash,
          }),
        });
        const presignData = await presignRes.json();

        if (presignRes.status === 409 && presignData.duplicate) {
          skipped.push(presignData.error || `"${file.name}" was skipped as a duplicate.`);
          continue;
        }

        if (!presignRes.ok) {
          setError(presignData.error || `Could not prepare ${file.name}.`);
          setSkippedMessages(skipped);
          setSubmitting(false);
          return;
        }

        const putRes = await fetch(presignData.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });

        if (!putRes.ok) {
          setError(`Upload failed for ${file.name}. Check storage settings.`);
          setSkippedMessages(skipped);
          setSubmitting(false);
          return;
        }

        attachments.push({
          key: presignData.key,
          filename: file.name,
          size_bytes: file.size,
          mime_type: file.type || "application/octet-stream",
          sha256: hash,
        });
      }

      if (!bodyText.trim() && pendingLinks.length === 0 && attachments.length === 0) {
        setSkippedMessages(skipped);
        setFiles([]);
        setSubmitting(false);
        return;
      }

      const saveRes = await fetch(`/api/units/${unitId}/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: cleanName,
          bodyText: bodyText.trim() || null,
          links: pendingLinks,
          attachments,
        }),
      });
      const saveData = await saveRes.json();

      if (!saveRes.ok) {
        setError(saveData.error || "Could not save upload.");
        setSkippedMessages(skipped);
        setSubmitting(false);
        return;
      }

      setBodyText("");
      setLinkLabel("");
      setLinkUrl("");
      setLinks([]);
      setFiles([]);
      setSkippedMessages(skipped);
      setNotice(
        skipped.length > 0
          ? "Posted the remaining non-duplicate items."
          : "Posted to unit."
      );
      setSubmitting(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onPaste={handlePaste}
      className="rounded-lg border border-neutral-200 bg-white p-4 space-y-3 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Post to this unit</h2>
        <input
          type="text"
          value={authorName}
          onChange={(e) => setAuthorName(e.target.value)}
          placeholder="Your name"
          className="w-44 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
          required
        />
      </div>

      <textarea
        value={bodyText}
        onChange={(e) => setBodyText(e.target.value)}
        rows={3}
        placeholder="Class notes, lecturer remarks, CAT scope, or paste a screenshot (Ctrl+V)..."
        className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        <input
          type="text"
          value={linkLabel}
          onChange={(e) => setLinkLabel(e.target.value)}
          placeholder="Link label (e.g. Meet link)"
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
        />
        <input
          type="url"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          placeholder="https://..."
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
        />
        <button
          type="button"
          onClick={handleAddLink}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-950 dark:hover:bg-neutral-800"
        >
          Add link
        </button>
      </div>

      {links.length > 0 ? (
        <ul className="flex flex-wrap gap-2 text-xs">
          {links.map((item, idx) => (
            <li
              key={`${item.url}-${idx}`}
              className="flex items-center gap-1.5 rounded bg-neutral-100 px-2 py-1 dark:bg-neutral-800"
            >
              <span>{item.label}</span>
              <button
                type="button"
                onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2 text-xs">
          {files.map((file, idx) => (
            <li
              key={`${file.name}-${file.size}-${idx}`}
              className="flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1 dark:border-neutral-700 dark:bg-neutral-800"
            >
              <span className="max-w-[220px] truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="cursor-pointer text-xs font-medium text-neutral-900 underline underline-offset-4 hover:text-neutral-600 dark:text-neutral-100 dark:hover:text-neutral-300">
          Choose files
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              appendFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {submitting ? "Uploading..." : "Post upload"}
        </button>
      </div>

      {skippedMessages.length > 0 ? (
        <ul className="space-y-1 rounded border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {skippedMessages.map((msg, idx) => (
            <li key={idx}>{msg}</li>
          ))}
        </ul>
      ) : null}

      {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
      {notice ? <p className="text-xs text-emerald-700 dark:text-emerald-400">{notice}</p> : null}
    </form>
  );
}
