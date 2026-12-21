import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, comments, units, uploads } from "@/db/schema";
import { checkRateLimit, getClientIp, requireMember } from "@/lib/guards";
import { createUploadUrl } from "@/lib/r2";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const BLOCKED_EXTENSIONS = new Set([
  "exe",
  "apk",
  "sh",
  "bat",
  "cmd",
  "ps1",
  "msi",
  "dmg",
  "js",
  "mjs",
  "cjs",
  "html",
  "htm",
  "svg",
  "php",
  "py",
]);

const presignSchema = z.object({
  unitId: z.string().uuid(),
  filename: z.string().trim().min(1).max(180),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
  sha256: z.string().trim().regex(/^[a-f0-9]{64}$/i),
});

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "file";
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx === -1 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toLowerCase();
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`presign:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many upload requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = presignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid file metadata or file exceeds 25 MB." },
      { status: 400 }
    );
  }

  const [row] = await db
    .select({ unitId: units.id, cohortSlug: cohorts.slug, cohortId: cohorts.id })
    .from(units)
    .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
    .where(eq(units.id, parsed.data.unitId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Unit not found." }, { status: 404 });
  }

  const guard = await requireMember(row.cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const ext = getExtension(parsed.data.filename);
  if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(parsed.data.contentType)) {
    return NextResponse.json(
      { error: "File type not allowed. Upload PDF, Office docs, TXT/CSV, or JPG/PNG/WebP images." },
      { status: 400 }
    );
  }

  const normalizedHash = parsed.data.sha256.toLowerCase();

  const cohortUploads = await db
    .select({
      unitCode: units.code,
      unitTitle: units.title,
      attachments: uploads.attachments,
    })
    .from(uploads)
    .innerJoin(units, eq(uploads.unitId, units.id))
    .where(eq(units.cohortId, row.cohortId));

  for (const entry of cohortUploads) {
    const match = entry.attachments.find(
      (att) => att.sha256.toLowerCase() === normalizedHash
    );
    if (match) {
      return NextResponse.json(
        {
          duplicate: true,
          error: `"${parsed.data.filename}" was skipped — already uploaded in ${entry.unitCode} (${entry.unitTitle}) as "${match.filename}".`,
        },
        { status: 409 }
      );
    }
  }

  const cohortComments = await db
    .select({
      unitCode: units.code,
      unitTitle: units.title,
      attachments: comments.attachments,
    })
    .from(comments)
    .innerJoin(uploads, eq(comments.uploadId, uploads.id))
    .innerJoin(units, eq(uploads.unitId, units.id))
    .where(eq(units.cohortId, row.cohortId));

  for (const entry of cohortComments) {
    const match = entry.attachments.find(
      (att) => att.sha256.toLowerCase() === normalizedHash
    );
    if (match) {
      return NextResponse.json(
        {
          duplicate: true,
          error: `"${parsed.data.filename}" was skipped — already posted in a comment under ${entry.unitCode} (${entry.unitTitle}) as "${match.filename}".`,
        },
        { status: 409 }
      );
    }
  }

  const safeFilename = sanitizeFilename(parsed.data.filename);
  const key = `${row.cohortId}/${row.unitId}/${randomUUID()}-${safeFilename}`;

  const uploadUrl = await createUploadUrl({
    key,
    contentType: parsed.data.contentType,
    contentLength: parsed.data.sizeBytes,
  });

  return NextResponse.json({
    uploadUrl,
    key,
    filename: parsed.data.filename,
  });
}
