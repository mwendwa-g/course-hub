import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, units, uploads } from "@/db/schema";
import { requireAdmin } from "@/lib/guards";
import { deleteR2Object } from "@/lib/r2";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ uploadId: string }> }
) {
  const { uploadId } = await context.params;
  if (!uuidSchema.safeParse(uploadId).success) {
    return NextResponse.json({ error: "Invalid upload ID." }, { status: 400 });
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

  await Promise.allSettled(
    row.attachments.map((att) => deleteR2Object(att.key))
  );

  await db.delete(uploads).where(eq(uploads.id, row.uploadId));

  return NextResponse.json({ ok: true });
}
