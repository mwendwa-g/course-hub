"use client";

import { useEffect, useState, type ClipboardEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { UploadAttachment, UploadLink } from "@/db/schema";

const NAME_STORAGE_KEY = "course_hub_display_name";

export type FeedComment = {
  id: string;
  authorName: string;
  body: string;
  attachments: UploadAttachment[];
  createdAt: string;
};

export type FeedUpload = {
  id: string;
  authorName: string;
  bodyText: string | null;
  links: UploadLink[];
  attachments: UploadAttachment[];
  isPinned: boolean;
  createdAt: string;
  comments: FeedComment[];
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageAttachment(att: UploadAttachment): boolean {
  return att.mime_type.startsWith("image/");
}

const OFFICE_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function isOfficeAttachment(att: UploadAttachment): boolean {
  if (OFFICE_MIME_TYPES.has(att.mime_type)) return true;
  const lower = att.filename.toLowerCase();
  return lower.endsWith(".pptx") || lower.endsWith(".docx") || lower.endsWith(".xlsx");
}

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
  return new File([file], `comment-shot-${Date.now()}-${index + 1}.${ext}`, {
    type: file.type || "image/png",
  });
}

export function UploadCard({
  upload,
  unitId,
  unitCode,
  isAdmin,
}: {
  upload: FeedUpload;
  unitId: string;
  unitCode: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [commentAuthor, setCommentAuthor] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [commentSkipped, setCommentSkipped] = useState<string[]>([]);
  const [commentError, setCommentError] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(NAME_STORAGE_KEY);
    if (saved) setCommentAuthor(saved);
  }, []);

  function handleCommentPaste(e: ClipboardEvent<HTMLFormElement>) {
    const pasted: File[] = [];
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          pasted.push(normalizePastedImage(file, pasted.length));
        }
      }
    }
    if (pasted.length > 0) {
      e.preventDefault();
      setCommentFiles((prev) => [...prev, ...pasted]);
    }
  }

  function buildWhatsAppSummary(): string {
    const summaryParts: string[] = [`*${unitCode}* — uploaded by ${upload.authorName}`];
    if (upload.bodyText) {
      const trimmed = upload.bodyText.slice(0, 180);
      summaryParts.push(upload.bodyText.length > 180 ? `${trimmed}...` : trimmed);
    }
    if (upload.attachments.length > 0) {
      summaryParts.push(
        `Files: ${upload.attachments.map((att) => att.filename).join(", ")}`
      );
    }
    if (upload.links.length > 0) {
      summaryParts.push(`Links: ${upload.links.map((l) => l.label).join(", ")}`);
    }
    summaryParts.push(window.location.href);
    return summaryParts.join("\n");
  }

  async function handleCopyWhatsApp() {
    try {
      await navigator.clipboard.writeText(buildWhatsAppSummary());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleShareWhatsApp() {
    const shareUrl = new URL("https://wa.me");
    shareUrl.searchParams.set("text", buildWhatsAppSummary());
    window.open(shareUrl.toString(), "_blank", "noopener,noreferrer");
  }

  async function handleTogglePin() {
    setBusy(true);
    await fetch(`/api/uploads/${upload.id}/pin`, { method: "PATCH" });
    setBusy(false);
    router.refresh();
  }

  async function handleDeleteUpload() {
    if (!window.confirm("Delete this entire post and all its files?")) return;
    setBusy(true);
    await fetch(`/api/uploads/${upload.id}`, { method: "DELETE" });
    setBusy(false);
    router.refresh();
  }

  async function handleDeleteSingleAttachment(key: string, filename: string) {
    if (!window.confirm(`Delete "${filename}" from this post?`)) return;
    setBusy(true);
    await fetch(`/api/uploads/${upload.id}/attachment`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    setBusy(false);
    router.refresh();
  }

  async function handleDeleteComment(commentId: string) {
    if (!window.confirm("Delete this comment?")) return;
    await fetch(`/api/comments/${commentId}`, { method: "DELETE" });
    router.refresh();
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    setCommentError("");
    setCommentSkipped([]);

    const cleanName = commentAuthor.trim();
    const cleanBody = commentBody.trim();

    if (cleanName.length < 2) {
      setCommentError("Enter your name (at least 2 characters).");
      return;
    }

    if (!cleanBody && commentFiles.length === 0) {
      setCommentError("Write a comment or paste a screenshot (Ctrl+V).");
      return;
    }

    setPostingComment(true);
    window.localStorage.setItem(NAME_STORAGE_KEY, cleanName);

    try {
      const uploadedAttachments: UploadAttachment[] = [];
      const skipped: string[] = [];

      for (const file of commentFiles) {
        const hash = await sha256Hex(file);
        const presignRes = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            unitId,
            filename: file.name,
            contentType: file.type || "image/png",
            sizeBytes: file.size,
            sha256: hash,
          }),
        });
        const presignData = await presignRes.json();

        if (presignRes.status === 409 && presignData.duplicate) {
          skipped.push(
            presignData.error || `"${file.name}" was skipped as a duplicate.`
          );
          continue;
        }

        if (!presignRes.ok) {
          setCommentError(presignData.error || `Could not upload ${file.name}.`);
          setCommentSkipped(skipped);
          setPostingComment(false);
          return;
        }

        const putRes = await fetch(presignData.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "image/png" },
          body: file,
        });

        if (!putRes.ok) {
          setCommentError(`Upload failed for ${file.name}.`);
          setCommentSkipped(skipped);
          setPostingComment(false);
          return;
        }

        uploadedAttachments.push({
          key: presignData.key,
          filename: file.name,
          size_bytes: file.size,
          mime_type: file.type || "image/png",
          sha256: hash,
        });
      }

      if (!cleanBody && uploadedAttachments.length === 0) {
        setCommentSkipped(skipped);
        setCommentFiles([]);
        setPostingComment(false);
        return;
      }

      const res = await fetch(`/api/uploads/${upload.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: cleanName,
          body: cleanBody,
          attachments: uploadedAttachments,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setCommentError(data.error || "Could not post comment.");
        setCommentSkipped(skipped);
        setPostingComment(false);
        return;
      }

      setCommentBody("");
      setCommentFiles([]);
      setCommentSkipped(skipped);
      setPostingComment(false);
      router.refresh();
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : "Could not post comment.");
      setPostingComment(false);
    }
  }

  const imageAttachments = upload.attachments.filter(isImageAttachment);
  const documentAttachments = upload.attachments.filter((att) => !isImageAttachment(att));

  return (
    <article
      className={`rounded-lg border p-4 space-y-3 ${
        upload.isPinned
          ? "border-neutral-900 bg-neutral-50 dark:border-neutral-400 dark:bg-neutral-900/90"
          : "border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
        <div className="flex items-center gap-2">
          {upload.isPinned ? (
            <span className="rounded bg-neutral-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900">
              PINNED
            </span>
          ) : null}
          <span className="font-medium text-neutral-900 dark:text-neutral-100">
            {upload.authorName}
          </span>
          <span>·</span>
          <time dateTime={upload.createdAt}>
            {new Date(upload.createdAt).toLocaleString()}
          </time>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="rounded border border-neutral-300 px-2 py-1 text-[11px] hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            Share to WhatsApp
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="rounded border border-neutral-300 px-2 py-1 text-[11px] hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {copied ? "Copied" : "Copy"}
          </button>

          {isAdmin ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleTogglePin}
                className="rounded border border-neutral-300 px-2 py-1 text-[11px] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                {upload.isPinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteUpload}
                className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/50"
              >
                Delete post
              </button>
            </>
          ) : null}
        </div>
      </div>

      {upload.bodyText ? (
        <p className="whitespace-pre-wrap text-sm text-neutral-900 dark:text-neutral-100">
          {upload.bodyText}
        </p>
      ) : null}

      {upload.links.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {upload.links.map((link, idx) => (
            <li key={`${link.url}-${idx}`}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-neutral-900 dark:text-neutral-100"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {imageAttachments.length > 0 ? (
        <div className="space-y-3">
          {imageAttachments.map((att) => {
            const inlineSrc = `/api/files/download?uploadId=${encodeURIComponent(
              upload.id
            )}&key=${encodeURIComponent(att.key)}&inline=1`;
            return (
              <figure
                key={att.key}
                className="overflow-hidden rounded-md border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950"
              >
                <a href={inlineSrc} target="_blank" rel="noopener noreferrer">
                  <img
                    src={inlineSrc}
                    alt={att.filename}
                    className="w-full h-auto object-contain"
                  />
                </a>
                {isAdmin ? (
                  <figcaption className="flex items-center justify-between border-t border-neutral-200 bg-white px-3 py-1.5 text-[11px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                    <span className="truncate">{att.filename}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteSingleAttachment(att.key, att.filename)}
                      className="text-red-700 hover:underline disabled:opacity-50 dark:text-red-400"
                    >
                      Delete file
                    </button>
                  </figcaption>
                ) : null}
              </figure>
            );
          })}
        </div>
      ) : null}

      {documentAttachments.length > 0 ? (
        <ul className="space-y-1.5">
          {documentAttachments.map((att) => {
            const previewHref = isOfficeAttachment(att)
              ? `/api/files/download?uploadId=${encodeURIComponent(
                  upload.id
                )}&key=${encodeURIComponent(att.key)}&viewer=office`
              : `/api/files/download?uploadId=${encodeURIComponent(
                  upload.id
                )}&key=${encodeURIComponent(att.key)}&inline=1`;
            const downloadHref = `/api/files/download?uploadId=${encodeURIComponent(
              upload.id
            )}&key=${encodeURIComponent(att.key)}`;
            return (
              <li
                key={att.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950"
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {att.filename}
                </span>
                <div className="flex shrink-0 items-center gap-3">
                  <a
                    href={previewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Preview
                  </a>
                  <a href={downloadHref} className="underline">
                    Download ({formatBytes(att.size_bytes)})
                  </a>
                  {isAdmin ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteSingleAttachment(att.key, att.filename)}
                      className="text-red-700 hover:underline disabled:opacity-50 dark:text-red-400"
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="border-t border-neutral-200 pt-3 space-y-2 dark:border-neutral-800">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Comments ({upload.comments.length})
        </p>

        {upload.comments.length > 0 ? (
          <ul className="space-y-2">
            {upload.comments.map((comment) => (
              <li
                key={comment.id}
                className="space-y-2 rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-semibold">{comment.authorName}</span>
                    {comment.body ? <span>: {comment.body}</span> : null}
                  </div>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteComment(comment.id)}
                      className="shrink-0 text-[11px] text-red-600 hover:underline dark:text-red-400"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>

                {comment.attachments.length > 0 ? (
                  <div className="space-y-2">
                    {comment.attachments.map((att) => {
                      const imgSrc = `/api/files/download?commentId=${encodeURIComponent(
                        comment.id
                      )}&key=${encodeURIComponent(att.key)}&inline=1`;
                      return (
                        <a
                          key={att.key}
                          href={imgSrc}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block overflow-hidden rounded border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
                        >
                          <img
                            src={imgSrc}
                            alt={att.filename}
                            className="w-full h-auto object-contain"
                          />
                        </a>
                      );
                    })}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {commentFiles.length > 0 ? (
          <ul className="flex flex-wrap gap-2 text-xs">
            {commentFiles.map((file, idx) => (
              <li
                key={`${file.name}-${file.size}-${idx}`}
                className="flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-50 px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
              >
                <span className="max-w-[180px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setCommentFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <form
          onSubmit={handleAddComment}
          onPaste={handleCommentPaste}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={commentAuthor}
            onChange={(e) => setCommentAuthor(e.target.value)}
            placeholder="Your name"
            className="w-32 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            required
          />
          <input
            type="text"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Write a reply or paste a screenshot (Ctrl+V)..."
            className="min-w-[180px] flex-1 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
          />
          <label className="cursor-pointer text-[11px] font-medium underline underline-offset-4 hover:text-neutral-600 dark:hover:text-neutral-300">
            Image
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length > 0) {
                  setCommentFiles((prev) => [...prev, ...picked]);
                }
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="submit"
            disabled={postingComment}
            className="rounded bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            {postingComment ? "..." : "Reply"}
          </button>
        </form>

        {commentSkipped.length > 0 ? (
          <ul className="space-y-1 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
            {commentSkipped.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        ) : null}

        {commentError ? (
          <p className="text-xs text-red-600 dark:text-red-400">{commentError}</p>
        ) : null}
      </div>
    </article>
  );
}
