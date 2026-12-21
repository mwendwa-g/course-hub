import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export type CohortRole = "member" | "admin";

export type CohortSession = {
  cohortId: string;
  role: CohortRole;
  accessVersion: number;
};

const COOKIE_MAX_AGE = 60 * 60 * 24 * 120; // 120 days (~one semester)

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long.");
  }
  return secret;
}

function cookieName(cohortId: string): string {
  return `ch_session_${cohortId}`;
}

function sign(payloadB64: string): string {
  return createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");
}

export function encodeSession(session: CohortSession): string {
  const payloadB64 = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  const signature = sign(payloadB64);
  return `${payloadB64}.${signature}`;
}

export function decodeSession(token: string | undefined): CohortSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = sign(payloadB64);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (
      typeof parsed?.cohortId === "string" &&
      (parsed?.role === "member" || parsed?.role === "admin") &&
      typeof parsed?.accessVersion === "number"
    ) {
      return parsed as CohortSession;
    }
    return null;
  } catch {
    return null;
  }
}

export async function setCohortSessionCookie(session: CohortSession): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(cookieName(session.cohortId), encodeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function getCohortSession(cohortId: string): Promise<CohortSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(cookieName(cohortId))?.value;
  const session = decodeSession(raw);
  if (!session || session.cohortId !== cohortId) return null;
  return session;
}
