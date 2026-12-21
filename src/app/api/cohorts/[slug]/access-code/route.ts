import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts } from "@/db/schema";
import { hashCode, verifyCode } from "@/lib/codes";
import { requireAdmin } from "@/lib/guards";
import { setCohortSessionCookie } from "@/lib/session";

const rotateSchema = z.object({
  newAccessCode: z.string().trim().min(4).max(64),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const guard = await requireAdmin(slug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = rotateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "New class access code must be 4 to 64 characters." },
      { status: 400 }
    );
  }

  if (verifyCode(parsed.data.newAccessCode, guard.cohort.adminCodeHash)) {
    return NextResponse.json(
      { error: "Class access code must be different from the admin code." },
      { status: 400 }
    );
  }

  const [updated] = await db
    .update(cohorts)
    .set({
      accessCodeHash: hashCode(parsed.data.newAccessCode),
      accessVersion: sql`${cohorts.accessVersion} + 1`,
    })
    .where(eq(cohorts.id, guard.cohort.id))
    .returning({
      id: cohorts.id,
      accessVersion: cohorts.accessVersion,
    });

  await setCohortSessionCookie({
    cohortId: updated.id,
    role: "admin",
    accessVersion: updated.accessVersion,
  });

  return NextResponse.json({ ok: true, accessVersion: updated.accessVersion });
}
