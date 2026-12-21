import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, units, uploads } from "@/db/schema";
import { requireAdmin } from "@/lib/guards";
import { deleteR2Object } from "@/lib/r2";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  key: z.string().trim().min(1).max(300),
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uploadId: string }> }
) {
  const { uploadId } = await context.params;
  if (!uuidSchema.safeParse(uploadId).success) {
    return NextResponse.json({ error: "Invalid upload ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing file key." }, { status: 400 });
  }

  const [row] = await db
    .select({
      uploadId: uploads.id,
      attachments: uploads.attachments,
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

  const guard = await requireAdmin(row.cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const target = row.attachments.find((att) => att.key === parsed.data.key);
  if (!target) {
    return NextResponse.json({ error: "File not found on this post." }, { status: 404 });
  }

  await deleteR2Object(target.key);

  const remaining = row.attachments.filter((att) => att.key !== target.key);
  await db
    .update(uploads)
    .set({ attachments: remaining })
    .where(eq(uploads.id, row.uploadId));

  return NextResponse.json({ ok: true, remainingCount: remaining.length });
}