import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cohorts } from "@/db/schema";
import { getCohortSession, type CohortSession } from "@/lib/session";

type CohortRow = typeof cohorts.$inferSelect;

export type GuardResult =
  | { ok: true; cohort: CohortRow; session: CohortSession }
  | { ok: false; status: 401 | 403 | 404; error: string };

export async function requireMember(slug: string): Promise<GuardResult> {
  const [cohort] = await db
    .select()
    .from(cohorts)
    .where(eq(cohorts.slug, slug.trim().toLowerCase()))
    .limit(1);

  if (!cohort) {
    return { ok: false, status: 404, error: "Cohort not found." };
  }

  const session = await getCohortSession(cohort.id);
  if (!session || session.accessVersion !== cohort.accessVersion) {
    return { ok: false, status: 401, error: "Class access code required." };
  }

  return { ok: true, cohort, session };
}

export async function requireAdmin(slug: string): Promise<GuardResult> {
  const result = await requireMember(slug);
  if (!result.ok) return result;

  if (result.session.role !== "admin") {
    return { ok: false, status: 403, error: "Admin access required." };
  }

  return result;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  key: string,
  limit = 10,
  windowMs = 60_000
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const current = rateBuckets.get(key);

  if (!current || current.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}
