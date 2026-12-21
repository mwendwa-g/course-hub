import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, comments, units, uploads } from "@/db/schema";
import { checkRateLimit, getClientIp, requireMember } from "@/lib/guards";

const uuidSchema = z.string().uuid();

const commentSchema = z.object({
  authorName: z.string().trim().min(2).max(60),
  body: z.string().trim().max(2000).optional().default(""),
  attachments: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(300),
        filename: z.string().trim().min(1).max(180),
        size_bytes: z.number().int().positive().max(25 * 1024 * 1024),
        mime_type: z.string().trim().min(1).max(120),
        sha256: z.string().trim().regex(/^[a-f0-9]{64}$/i),
      })
    )
    .max(6)
    .default([]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ uploadId: string }> }
) {
  const { uploadId } = await context.params;
  if (!uuidSchema.safeParse(uploadId).success) {
    return NextResponse.json({ error: "Invalid upload ID." }, { status: 400 });
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit(`comment:${uploadId}:${ip}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many comments. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const [row] = await db
    .select({
      uploadId: uploads.id,
      cohortId: cohorts.id,
      unitId: units.id,
      cohortSlug: cohorts.slug,
    })
    .from(uploads)
    .innerJoin(units, eq(uploads.unitId, units.id))
    .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
    .where(eq(uploads.id, uploadId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Upload not found." }, { status: 404 });
  }

  const guard = await requireMember(row.cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter your name (min 2 chars) and a comment or screenshot." },
      { status: 400 }
    );
  }

  const cleanBody = parsed.data.body.trim();
  const attachments = parsed.data.attachments;
  if (!cleanBody && attachments.length === 0) {
    return NextResponse.json(
      { error: "Write a comment or paste a screenshot." },
      { status: 400 }
    );
  }

  const expectedPrefix = `${row.cohortId}/${row.unitId}/`;
  if (attachments.some((att) => !att.key.startsWith(expectedPrefix))) {
    return NextResponse.json({ error: "Invalid attachment path." }, { status: 400 });
  }

  const [created] = await db
    .insert(comments)
    .values({
      uploadId: row.uploadId,
      authorName: parsed.data.authorName,
      body: cleanBody,
      attachments: attachments.map((att) => ({
        ...att,
        sha256: att.sha256.toLowerCase(),
      })),
    })
    .returning();

  return NextResponse.json({ comment: created }, { status: 201 });
}
