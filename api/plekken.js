// Vercel Function: POST /api/plekken, the places on the photos as a person corrected them. Logic in lib/logboek.js.

import { handleMarkings } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function POST(request) {
  return handleMarkings(request, { env: process.env, store });
}
