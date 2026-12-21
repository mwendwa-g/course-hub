import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, comments, units, uploads } from "@/db/schema";
import { requireAdmin } from "@/lib/guards";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ commentId: string }> }
) {
  const { commentId } = await context.params;
  if (!uuidSchema.safeParse(commentId).success) {
    return NextResponse.json({ error: "Invalid comment ID." }, { status: 400 });
  }

  const [row] = await db
    .select({
      commentId: comments.id,
      cohortSlug: cohorts.slug,
    })
    .from(comments)
    .innerJoin(uploads, eq(comments.uploadId, uploads.id))
    .innerJoin(units, eq(uploads.unitId, units.id))
    .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
    .where(eq(comments.id, commentId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const guard = await requireAdmin(row.cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  await db.delete(comments).where(eq(comments.id, row.commentId));

  return NextResponse.json({ ok: true });
}
