// The shared access code of the pilot. One code for everyone who may use the tool; no accounts.

import { createHash, timingSafeEqual } from "node:crypto";
import { fail } from "./antwoord.js";

const digest = (text) => createHash("sha256").update(text, "utf8").digest();

/** True when the given code is the configured one. Compared in constant time, so the answer time tells nothing. */
export function codeOk(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || expected === "") return false;
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * The error answer when the code does not give access, or null when it does. On Vercel the tool is closed without a
 * configured code; on a developer's machine without a code it is open.
 */
export function accessError(given, env) {
  const expected = env.DIJKWACHT_TOEGANGSCODE;
  if (!expected && env.VERCEL) return fail(503, "De tool is nog niet ingericht: er is geen toegangscode ingesteld.");
  if (expected && !codeOk(given, expected)) return fail(401, "De toegangscode klopt niet.");
  return null;
}
