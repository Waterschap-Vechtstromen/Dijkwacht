// Where the assessments are kept: per assessment a folder beoordelingen/<id>/ with record.json and the photos.
// On Vercel the folder lives in a private Vercel Blob store (only the functions can read it); on a developer's machine
// in a folder on disk; in the tests in memory. The archive does not care which: it gets a "bucket" with put, get, list.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/** An assessment id as the server makes it (crypto.randomUUID). Anything else is refused before it becomes a path. */
export const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const ROOT = "beoordelingen/";
const recordPath = (id) => `${ROOT}${id}/record.json`;
/** Whether the exercise is running: { oefening, sinds }. One for everyone, so it holds on every laptop at once. */
const MODE = "instellingen/stand.json";
const NO_EXERCISE = { oefening: false, sinds: null };

export function archive(bucket) {
  return {
    async readMode() {
      const found = await bucket.get(MODE);
      return found ? JSON.parse(await new Response(found.body).text()) : NO_EXERCISE;
    },
    saveMode: (mode) => bucket.put(MODE, JSON.stringify(mode), "application/json"),
    saveRecord: (record) => bucket.put(recordPath(record.id), JSON.stringify(record), "application/json"),
    async readRecord(id) {
      const found = await bucket.get(recordPath(id));
      return found ? JSON.parse(await new Response(found.body).text()) : null;
    },
    /** Stores a photo and returns its path, which goes into the record. */
    async savePhoto(id, number, type, bytes) {
      const path = `${ROOT}${id}/foto-${number}.${EXTENSION[type] ?? "bin"}`;
      await bucket.put(path, bytes, type);
      return path;
    },
    /** { body, type } of a photo, or null. */
    readPhoto: (path) => bucket.get(path),
    async recordIds() {
      const paths = await bucket.list(ROOT);
      return paths.filter((path) => path.endsWith("/record.json")).map((path) => path.slice(ROOT.length).split("/")[0]);
    },
  };
}

/**
 * A private Vercel Blob store, through the functions put, get and list of @vercel/blob (2.3 or newer). The record is
 * overwritten when a verdict comes in, so reads skip the cache: they then always show the latest version.
 */
export function blobBucket({ put, get, list }) {
  return {
    async put(path, body, type) {
      await put(path, body, { access: "private", contentType: type, addRandomSuffix: false, allowOverwrite: true });
    },
    async get(path) {
      const found = await get(path, { access: "private", useCache: false });
      if (!found || found.statusCode !== 200) return null;
      return { body: found.stream, type: found.blob.contentType };
    },
    async list(prefix) {
      const paths = [];
      let cursor;
      do {
        const page = await list({ prefix, cursor });
        paths.push(...page.blobs.map((blob) => blob.pathname));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return paths;
    },
  };
}

/** For the tests. */
export function memoryBucket() {
  const files = new Map();
  return {
    async put(path, body, type) {
      files.set(path, { body: typeof body === "string" ? body : new Uint8Array(body), type });
    },
    async get(path) {
      const file = files.get(path);
      return file ? { body: file.body, type: file.type } : null;
    },
    async list(prefix) {
      return [...files.keys()].filter((path) => path.startsWith(prefix));
    },
  };
}

/** For the local server (npm run dev): the files in a folder on disk, with the type in a file next to each. */
export function folderBucket(folder) {
  return {
    async put(path, body, type) {
      const file = join(folder, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      await writeFile(`${file}.type`, type);
    },
    async get(path) {
      try {
        const file = join(folder, path);
        return { body: await readFile(file), type: await readFile(`${file}.type`, "utf8") };
      } catch {
        return null;
      }
    },
    async list(prefix) {
      try {
        const entries = await readdir(join(folder, prefix), { recursive: true });
        return entries.filter((entry) => !entry.endsWith(".type")).map((entry) => `${prefix}${entry.replaceAll("\\", "/")}`);
      } catch {
        return [];
      }
    },
  };
}
