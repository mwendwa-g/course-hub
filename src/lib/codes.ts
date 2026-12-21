import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;

function normalizeCode(code: string): string {
  return code.trim();
}

export function hashCode(rawCode: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(normalizeCode(rawCode), salt, KEY_LENGTH).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyCode(rawCode: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;

  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(normalizeCode(rawCode), salt, expected.length);

  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}
