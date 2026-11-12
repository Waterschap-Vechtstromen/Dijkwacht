// The store of the functions on Vercel: the private Blob store connected to the project. Connecting it sets
// BLOB_STORE_ID (the functions then sign in with OIDC); without it nothing is kept and the log is closed.
// A file starting with "_" is no function on Vercel.

import { get, list, put } from "@vercel/blob";
import { archive, blobBucket } from "../lib/opslag.js";

export const store = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN ? archive(blobBucket({ put, get, list })) : null;
