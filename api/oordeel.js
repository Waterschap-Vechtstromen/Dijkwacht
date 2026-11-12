// Vercel Function: POST /api/oordeel, the verdict of the coordinator on an assessment. Logic in lib/logboek.js.

import { handleVerdict } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function POST(request) {
  return handleVerdict(request, { env: process.env, store });
}
