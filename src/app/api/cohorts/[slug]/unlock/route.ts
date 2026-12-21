import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts } from "@/db/schema";
import { verifyCode } from "@/lib/codes";
import { checkRateLimit, getClientIp } from "@/lib/guards";
import { setCohortSessionCookie, type CohortRole } from "@/lib/session";

const unlockSchema = z.object({
  code: z.string().trim().min(1).max(64),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const normalizedSlug = slug.trim().toLowerCase();

  const ip = getClientIp(request);
  const rate = checkRateLimit(`unlock:${normalizedSlug}:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter the class access code." }, { status: 400 });
  }

  const [cohort] = await db
    .select()
    .from(cohorts)
    .where(eq(cohorts.slug, normalizedSlug))
    .limit(1);

  if (!cohort) {
    return NextResponse.json({ error: "Cohort not found." }, { status: 404 });
  }

  let role: CohortRole | null = null;
  if (verifyCode(parsed.data.code, cohort.adminCodeHash)) {
    role = "admin";
  } else if (verifyCode(parsed.data.code, cohort.accessCodeHash)) {
    role = "member";
  }

  if (!role) {
    return NextResponse.json({ error: "Invalid access code." }, { status: 401 });
  }

  await setCohortSessionCookie({
    cohortId: cohort.id,
    role,
    accessVersion: cohort.accessVersion,
  });

  return NextResponse.json({ ok: true, role, slug: cohort.slug });
}
