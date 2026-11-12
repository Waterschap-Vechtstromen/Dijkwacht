// Vercel Function: POST /api/beoordeel. All logic is in lib/handler.js, so the local server and the tests use the same code.

import { makeClient } from "../lib/beoordeling.js";
import { handleAssess } from "../lib/handler.js";
import { store } from "./_opslag.js";

export function POST(request) {
  return handleAssess(request, { env: process.env, makeClient, store });
}
