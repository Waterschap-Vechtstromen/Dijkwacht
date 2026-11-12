// Vercel Function: POST /api/deel, moves an assessment to the trials or to the exercise. Logic in lib/logboek.js.

import { handlePart } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function POST(request) {
  return handlePart(request, { env: process.env, store });
}
