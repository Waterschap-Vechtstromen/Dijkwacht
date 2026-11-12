// Vercel Function: GET /api/foto?id=...&n=1, a kept photo. Logic in lib/logboek.js.

import { handlePhoto } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function GET(request) {
  return handlePhoto(request, { env: process.env, store });
}
