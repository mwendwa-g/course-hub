import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts } from "@/db/schema";
import { hashCode } from "@/lib/codes";
import { checkRateLimit, getClientIp } from "@/lib/guards";
import { setCohortSessionCookie } from "@/lib/session";

const createCohortSchema = z.object({
  calendarYear: z.coerce.number().int().min(2020).max(2100),
  programme: z.string().trim().min(2).max(24),
  level: z.string().trim().min(2).max(16),
  accessCode: z.string().trim().min(4).max(64),
  adminCode: z.string().trim().min(6).max(64),
});

function slugPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`create-cohort:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createCohortSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check cohort fields and code lengths.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { calendarYear, accessCode, adminCode } = parsed.data;
  if (accessCode === adminCode) {
    return NextResponse.json(
      { error: "Admin code must be different from the class access code." },
      { status: 400 }
    );
  }

  const programme = parsed.data.programme.toUpperCase();
  const level = parsed.data.level.toUpperCase();
  const progSlug = slugPart(programme);
  const levelSlug = slugPart(level);

  if (!progSlug || !levelSlug) {
    return NextResponse.json(
      { error: "Programme and level must include letters or numbers." },
      { status: 400 }
    );
  }

  const slug = `${calendarYear}-${progSlug}-${levelSlug}`;

  const [existing] = await db
    .select({ id: cohorts.id })
    .from(cohorts)
    .where(eq(cohorts.slug, slug))
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { error: `Cohort ${calendarYear} ${programme} ${level} already exists.` },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(cohorts)
    .values({
      calendarYear,
      programme,
      level,
      slug,
      accessCodeHash: hashCode(accessCode),
      adminCodeHash: hashCode(adminCode),
    })
    .returning({
      id: cohorts.id,
      calendarYear: cohorts.calendarYear,
      programme: cohorts.programme,
      level: cohorts.level,
      slug: cohorts.slug,
      accessVersion: cohorts.accessVersion,
    });

  await setCohortSessionCookie({
    cohortId: created.id,
    role: "admin",
    accessVersion: created.accessVersion,
  });

  return NextResponse.json({ cohort: created }, { status: 201 });
}
