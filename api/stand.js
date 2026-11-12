// Vercel Function: POST /api/stand, starts or ends the exercise. Logic in lib/logboek.js.

import { handleMode } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function POST(request) {
  return handleMode(request, { env: process.env, store });
}
