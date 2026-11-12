// Vercel Function: GET /api/logboek (the list) and GET /api/logboek?id=... (one assessment). Logic in lib/logboek.js.

import { handleLog } from "../lib/logboek.js";
import { store } from "./_opslag.js";

export function GET(request) {
  return handleLog(request, { env: process.env, store });
}
