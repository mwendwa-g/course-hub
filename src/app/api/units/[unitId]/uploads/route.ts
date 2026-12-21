import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, units, uploads } from "@/db/schema";
import { checkRateLimit, getClientIp, requireMember } from "@/lib/guards";

const uuidSchema = z.string().uuid();

const safeHttpUrl = z
  .string()
  .trim()
  .url()
  .max(1000)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Only http:// and https:// links are allowed.");

const createUploadSchema = z.object({
  authorName: z.string().trim().min(2).max(60),
  bodyText: z
    .string()
    .trim()
    .max(10_000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        url: safeHttpUrl,
      })
    )
    .max(10)
    .default([]),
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
    .max(10)
    .default([]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ unitId: string }> }
) {
  const { unitId } = await context.params;
  if (!uuidSchema.safeParse(unitId).success) {
    return NextResponse.json({ error: "Invalid unit ID." }, { status: 400 });
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit(`upload:${unitId}:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many posts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const [row] = await db
    .select({ unitId: units.id, cohortId: cohorts.id, cohortSlug: cohorts.slug })
    .from(units)
    .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
    .where(eq(units.id, unitId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Unit not found." }, { status: 404 });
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

  const parsed = createUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check your name, links (http/https only), and attachments." },
      { status: 400 }
    );
  }

  const { authorName, bodyText, links, attachments } = parsed.data;
  if (!bodyText && links.length === 0 && attachments.length === 0) {
    return NextResponse.json(
      { error: "Add a note, at least one link, or at least one file." },
      { status: 400 }
    );
  }

  const expectedPrefix = `${row.cohortId}/${row.unitId}/`;
  if (attachments.some((att) => !att.key.startsWith(expectedPrefix))) {
    return NextResponse.json({ error: "Invalid attachment path." }, { status: 400 });
  }

  const [created] = await db
    .insert(uploads)
    .values({
      unitId: row.unitId,
      authorName,
      bodyText,
      links,
      attachments: attachments.map((att) => ({
        ...att,
        sha256: att.sha256.toLowerCase(),
      })),
    })
    .returning();

  return NextResponse.json({ upload: created }, { status: 201 });
}
