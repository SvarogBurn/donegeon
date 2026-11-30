import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Where the bytes of the photos in notes are kept: a Cloudflare R2 bucket (S3's API, signed here with AWS's Signature
 * Version 4, so no SDK is needed) when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are set;
 * otherwise a folder beside the backend (`backend/.photos/`, for development). A photo is kept under
 * "<userId>/<photoId>", so an account's photos can be found together.
 */
export interface PhotoStore {
  put(key: string, bytes: Buffer, type: string): Promise<void>;
  /** Null when there is nothing under `key`. */
  get(key: string): Promise<Buffer | null>;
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

/** An R2 bucket, over S3's API. */
function r2Store(account: string, accessKey: string, secret: string, bucket: string): PhotoStore {
  const host = `${account}.r2.cloudflarestorage.com`;

  async function send(method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer, type?: string): Promise<Response> {
    const uri = `/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
    const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const payload = sha256(body ?? "");
    const headers: Record<string, string> = { host, "x-amz-content-sha256": payload, "x-amz-date": now, ...(type && { "content-type": type }) };
    const authorization = signature({ method, uri, headers, payload, region: "auto", accessKey, secret, now });
    const { host: _host, ...sent } = headers;
    const response = await fetch(`https://${host}${uri}`, {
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
    remove: (key) => rm(fileOf(key), { force: true }),
  };
}

let store: PhotoStore | null = null;

/** The store the settings ask for, made at its first use. */
export function photoStore(): PhotoStore {
  if (store) return store;
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, PHOTOS_DIR } = process.env;
  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET) store = r2Store(R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET);
  else {
    if (process.env.NODE_ENV === "production") console.warn("No R2 settings: photos are kept on the server's own disk, which the host may wipe");
    // The backend's folder: where it is started, in development and on the host alike.
    store = folderStore(PHOTOS_DIR ?? path.resolve(".photos"));
  }
  return store;
}

/** For the tests: another store, or back to the one the settings ask for (null). */
export const usePhotoStore = (other: PhotoStore | null) => void (store = other);
