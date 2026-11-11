// The shared access code of the pilot. One code for everyone who may use the tool; no accounts.

import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text) => createHash("sha256").update(text, "utf8").digest();

/** True when the given code is the configured one. Compared in constant time, so the answer time tells nothing. */
export function codeOk(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || expected === "") return false;
  return timingSafeEqual(digest(given), digest(expected));
}
