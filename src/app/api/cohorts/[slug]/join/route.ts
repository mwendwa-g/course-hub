import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cohorts } from "@/db/schema";
import { verifyCode } from "@/lib/codes";
import { checkRateLimit, getClientIp } from "@/lib/guards";
import { setCohortSessionCookie, type CohortRole } from "@/lib/session";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const normalizedSlug = slug.trim().toLowerCase();
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() || "";
  const cleanTarget = new URL(`/${normalizedSlug}`, url.origin);

  const ip = getClientIp(request);
  const rate = checkRateLimit(`join:${normalizedSlug}:${ip}`, 10, 60_000);
  if (!rate.allowed || !code) {
    return NextResponse.redirect(cleanTarget);
  }

  const [cohort] = await db
    .select()
    .from(cohorts)
    .where(eq(cohorts.slug, normalizedSlug))
    .limit(1);

  if (!cohort) {
    return NextResponse.redirect(cleanTarget);
  }

  let role: CohortRole | null = null;
  if (verifyCode(code, cohort.adminCodeHash)) {
    role = "admin";
  } else if (verifyCode(code, cohort.accessCodeHash)) {
    role = "member";
  }

  if (role) {
    await setCohortSessionCookie({
      cohortId: cohort.id,
      role,
      accessVersion: cohort.accessVersion,
    });
  }

  return NextResponse.redirect(cleanTarget);
}
