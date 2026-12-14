import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Where the bytes of the photos in notes are kept: a bucket at any service that speaks S3's API (Backblaze B2 has one free,
 * without a card; Cloudflare R2, AWS S3, MinIO and the like work too), signed here with AWS's Signature Version 4, so no
 * SDK is needed, when the S3_* settings (or the older R2_* ones) are set; otherwise a folder beside the backend
 * (`backend/.photos/`, for development). A photo is kept under "<userId>/<photoId>", so an account's photos can be found
 * together.
 */
export interface PhotoStore {
  put(key: string, bytes: Buffer, type: string): Promise<void>;
  /** Null when there is nothing under `key`. */
  get(key: string): Promise<Buffer | null>;
  /** Whether there is something under `key` (without fetching it). */
  has(key: string): Promise<boolean>;
  /** Removing what isn't there is no error. */
  remove(key: string): Promise<void>;
}

export const photoKey = (userId: string, photoId: string) => `${userId}/${photoId}`;

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();

/**
 * The Authorization header of a request to S3's API (AWS Signature Version 4). `headers` are the ones signed, by their
 * lower-case names, `host` among them; `now` is "YYYYMMDDTHHMMSSZ", as in its x-amz-date.
 */
export function signature(request: { method: string; uri: string; headers: Record<string, string>; payload: string; region: string; accessKey: string; secret: string; now: string }) {
  const { method, uri, headers, payload, region, accessKey, secret, now } = request;
  const day = now.slice(0, 8);
  const names = Object.keys(headers).sort();
  const canonical = [method, uri, "", names.map((name) => `${name}:${headers[name].trim()}\n`).join(""), names.join(";"), payload].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", now, scope, sha256(canonical)].join("\n");
  const signingKey = [region, "s3", "aws4_request"].reduce<Buffer>((key, part) => hmac(key, part), hmac(`AWS4${secret}`, day));
  return `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names.join(";")}, Signature=${createHmac("sha256", signingKey).update(toSign).digest("hex")}`;
}

/** Where a bucket is: the service's address (no trailing slash), its region, the key to it, and the bucket's name. */
export interface S3Settings {
  endpoint: string;
  region: string;
  accessKey: string;
  secret: string;
  bucket: string;
}

/**
 * The bucket the settings name, or null when they name none. S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and
 * S3_BUCKET, and S3_REGION, which can be left out when the address says it ("s3.eu-central-003.backblazeb2.com", as
 * Backblaze's and AWS's do; else "auto"). The older R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET
 * still work: they are a bucket at Cloudflare R2.
 */
export function s3Settings(env: Record<string, string | undefined>): S3Settings | null {
  const { S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET } = env;
  if (S3_ENDPOINT && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY && S3_BUCKET) {
    const endpoint = (/^https?:\/\//.test(S3_ENDPOINT) ? S3_ENDPOINT : `https://${S3_ENDPOINT}`).replace(/\/+$/, "");
    const region = S3_REGION || new URL(endpoint).hostname.match(/^s3[.-]([a-z0-9-]+)\./)?.[1] || "auto";
    return { endpoint, region, accessKey: S3_ACCESS_KEY_ID, secret: S3_SECRET_ACCESS_KEY, bucket: S3_BUCKET };
  }
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET) {
    return { endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, region: "auto", accessKey: R2_ACCESS_KEY_ID, secret: R2_SECRET_ACCESS_KEY, bucket: R2_BUCKET };
  }
  return null;
}

/** Where a photo is in the bucket: the address's own path (if any), the bucket, the key; each part escaped. */
export const objectPath = (settings: S3Settings, key: string) =>
  `${new URL(settings.endpoint).pathname.replace(/\/+$/, "")}/${settings.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

/** A bucket, over S3's API, addressed by path ("<endpoint>/<bucket>/<key>"), which every such service takes. */
function s3Store(settings: S3Settings): PhotoStore {
  const { endpoint, region, accessKey, secret } = settings;
  const { host, origin } = new URL(endpoint);

  async function send(method: "PUT" | "GET" | "HEAD" | "DELETE", key: string, body?: Buffer, type?: string): Promise<Response> {
    const uri = objectPath(settings, key);
    const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const payload = sha256(body ?? "");
    const headers: Record<string, string> = { host, "x-amz-content-sha256": payload, "x-amz-date": now, ...(type && { "content-type": type }) };
    const authorization = signature({ method, uri, headers, payload, region, accessKey, secret, now });
    const { host: _host, ...sent } = headers;
    const response = await fetch(`${origin}${uri}`, {
      method,
      body: body ? new Uint8Array(body) : undefined,
      headers: { ...sent, authorization },
    });
    if (!response.ok && !(response.status === 404 && method !== "PUT")) throw new Error(`The photo store answered ${response.status} to ${method}: ${(await response.text()).slice(0, 300)}`);
    return response;
  }

  return {
    put: async (key, bytes, type) => void (await send("PUT", key, bytes, type)),
    get: async (key) => {
      const response = await send("GET", key);
      return response.status === 404 ? null : Buffer.from(await response.arrayBuffer());
    },
    has: async (key) => (await send("HEAD", key)).status !== 404,
    remove: async (key) => void (await send("DELETE", key)),
  };
}

/** A folder on the disk: `backend/.photos/` unless PHOTOS_DIR says another. */
function folderStore(folder: string): PhotoStore {
  const fileOf = (key: string) => path.join(folder, ...key.split("/"));
  return {
    put: async (key, bytes) => {
      await mkdir(path.dirname(fileOf(key)), { recursive: true });
      await writeFile(fileOf(key), bytes);
    },
    get: (key) => readFile(fileOf(key)).catch((err: NodeJS.ErrnoException) => (err.code === "ENOENT" ? null : Promise.reject(err))),
    has: (key) => stat(fileOf(key)).then(
      () => true,
      (err: NodeJS.ErrnoException) => (err.code === "ENOENT" ? false : Promise.reject(err)),
    ),
    remove: (key) => rm(fileOf(key), { force: true }),
  };
}

let store: PhotoStore | null = null;

/** The store the settings ask for, made at its first use. */
export function photoStore(): PhotoStore {
  if (store) return store;
  const settings = s3Settings(process.env);
  if (settings) store = s3Store(settings);
  else {
    if (process.env.NODE_ENV === "production") console.warn("No S3_* settings: photos are kept on the server's own disk, which the host may wipe");
    // The backend's folder: where it is started, in development and on the host alike.
    store = folderStore(process.env.PHOTOS_DIR ?? path.resolve(".photos"));
  }
  return store;
}

/** For the tests: another store, or back to the one the settings ask for (null). */
export const usePhotoStore = (other: PhotoStore | null) => void (store = other);
