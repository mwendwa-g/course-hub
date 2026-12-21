import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, units } from "@/db/schema";
import { requireAdmin } from "@/lib/guards";

const uuidSchema = z.string().uuid();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const updateUnitSchema = z.object({
  code: z.string().trim().min(2).max(24).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  lecturerName: optionalText(100),
  lecturerEmail: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, {
      message: "Enter a valid lecturer email.",
    }),
  lecturerPhone: optionalText(32),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ unitId: string }> }
) {
  const { unitId } = await context.params;
  if (!uuidSchema.safeParse(unitId).success) {
    return NextResponse.json({ error: "Invalid unit ID." }, { status: 400 });
  }

  const [row] = await db
    .select({ unit: units, cohortSlug: cohorts.slug })
    .from(units)
    .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
    .where(eq(units.id, unitId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Unit not found." }, { status: 404 });
  }

  const guard = await requireAdmin(row.cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateUnitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check unit fields and lecturer email format." },
      { status: 400 }
    );
  }

  const nextCode = parsed.data.code ? parsed.data.code.toUpperCase() : row.unit.code;
  if (nextCode !== row.unit.code) {
    const [dup] = await db
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.cohortId, row.unit.cohortId), eq(units.code, nextCode)))
      .limit(1);

    if (dup) {
      return NextResponse.json(
        { error: `Unit ${nextCode} already exists in this cohort.` },
        { status: 409 }
      );
    }
  }

  const [updated] = await db
    .update(units)
    .set({
      code: nextCode,
      title: parsed.data.title ?? row.unit.title,
      lecturerName:
        parsed.data.lecturerName !== undefined
          ? parsed.data.lecturerName
          : row.unit.lecturerName,
      lecturerEmail:
        parsed.data.lecturerEmail !== undefined
          ? parsed.data.lecturerEmail
          : row.unit.lecturerEmail,
      lecturerPhone:
        parsed.data.lecturerPhone !== undefined
          ? parsed.data.lecturerPhone
          : row.unit.lecturerPhone,
      updatedAt: new Date(),
    })
    .where(eq(units.id, unitId))
    .returning();

  return NextResponse.json({ unit: updated });
}
