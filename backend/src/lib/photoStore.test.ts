import { describe, expect, it } from "vitest";
import { objectPath, s3Settings, signature } from "./photoStore.js";

describe("signature", () => {
  // AWS's own example of a signed GET (Signature Version 4 for S3, "GET Object").
  it("signs as AWS's example does", () => {
    const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const header = signature({
      method: "GET",
      uri: "/test.txt",
      headers: { host: "examplebucket.s3.amazonaws.com", range: "bytes=0-9", "x-amz-content-sha256": empty, "x-amz-date": "20130524T000000Z" },
      payload: empty,
      region: "us-east-1",
      accessKey: "AKIAIOSFODNN7EXAMPLE",
      secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      now: "20130524T000000Z",
    });
    expect(header).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });
});

describe("s3Settings", () => {
  const keys = { S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret", S3_BUCKET: "photos" };

  it("reads the region from a Backblaze address", () => {
    expect(s3Settings({ ...keys, S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com/" })).toEqual({
      endpoint: "https://s3.eu-central-003.backblazeb2.com",
      region: "eu-central-003",
      accessKey: "id",
      secret: "secret",
      bucket: "photos",
    });
  });

  it("takes an address without https, and a region given", () => {
    const settings = s3Settings({ ...keys, S3_ENDPOINT: "minio.local:9000", S3_REGION: "us-east-1" });
    expect(settings?.endpoint).toBe("https://minio.local:9000");
    expect(settings?.region).toBe("us-east-1");
  });

  it("falls back to auto when the address doesn't say the region", () => {
    expect(s3Settings({ ...keys, S3_ENDPOINT: "https://storage.example.com" })?.region).toBe("auto");
  });

  it("still takes the older R2 settings", () => {
    expect(s3Settings({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET: "b" })).toEqual({
      endpoint: "https://acc.r2.cloudflarestorage.com",
      region: "auto",
      accessKey: "id",
      secret: "secret",
      bucket: "b",
    });
  });

  it("is null when a setting is missing", () => {
    expect(s3Settings({ ...keys })).toBeNull();
    expect(s3Settings({})).toBeNull();
  });
});

describe("objectPath", () => {
  const settings = { endpoint: "https://s3.example.com", region: "auto", accessKey: "", secret: "", bucket: "photos" };
  it("puts the bucket before the key, each part escaped", () => {
    expect(objectPath(settings, "user 1/abc")).toBe("/photos/user%201/abc");
  });
  it("keeps a path the address has", () => {
    expect(objectPath({ ...settings, endpoint: "https://example.com/storage/v1/s3" }, "u/p")).toBe("/storage/v1/s3/photos/u/p");
  });
});
