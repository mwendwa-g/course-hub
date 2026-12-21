import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { units } from "@/db/schema";
import { requireAdmin } from "@/lib/guards";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const createUnitSchema = z.object({
  code: z.string().trim().min(2).max(24),
  title: z.string().trim().min(2).max(120),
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

export async function POST(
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

  const parsed = createUnitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check the unit code, title, and optional lecturer fields." },
      { status: 400 }
    );
  }

  const code = parsed.data.code.toUpperCase();

  const [existing] = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.cohortId, guard.cohort.id), eq(units.code, code)))
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { error: `Unit ${code} already exists in this cohort.` },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(units)
    .values({
      cohortId: guard.cohort.id,
      code,
      title: parsed.data.title,
      lecturerName: parsed.data.lecturerName,
      lecturerEmail: parsed.data.lecturerEmail,
      lecturerPhone: parsed.data.lecturerPhone,
    })
    .returning();

  return NextResponse.json({ unit: created }, { status: 201 });
}
