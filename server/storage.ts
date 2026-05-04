// Storage helpers using AWS S3 SDK — compatible with MinIO (VPS) and AWS S3
// Environment variables required:
//   S3_ENDPOINT          e.g. http://minio:9000
//   S3_BUCKET            e.g. medsuite-exams
//   S3_ACCESS_KEY_ID     e.g. medsuite
//   S3_SECRET_ACCESS_KEY
//   S3_REGION            e.g. us-east-1
//   S3_FORCE_PATH_STYLE  "true" for MinIO

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function getS3Client(): S3Client {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION || "us-east-1";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY || "";
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === "true";

  return new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
  });
}

const BUCKET = process.env.S3_BUCKET || "medsuite-exams";

/** Ensure the bucket exists (idempotent — creates if missing) */
async function ensureBucket(client: S3Client): Promise<void> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
    } catch (createErr: any) {
      // BucketAlreadyOwnedByYou is fine — race condition
      if (createErr?.name !== "BucketAlreadyOwnedByYou") {
        throw createErr;
      }
    }
  }
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

/**
 * Upload bytes to S3 / MinIO.
 * Returns { key, url } where url is a presigned GET URL valid for 1 hour.
 */
export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream"
): Promise<{ key: string; url: string }> {
  const client = getS3Client();
  await ensureBucket(client);

  const key = normalizeKey(relKey);
  const body = typeof data === "string" ? Buffer.from(data) : data;

  await client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );

  // Generate a presigned URL valid for 1 hour
  const url = await getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: BUCKET, Key: key }),
    { expiresIn: 3600 }
  );

  return { key, url };
}

/**
 * Get a presigned download URL for an existing object.
 * Returns { key, url } where url is valid for 1 hour.
 */
export async function storageGet(
  relKey: string
): Promise<{ key: string; url: string }> {
  const client = getS3Client();
  const key = normalizeKey(relKey);

  const url = await getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: BUCKET, Key: key }),
    { expiresIn: 3600 }
  );

  return { key, url };
}

/**
 * Delete an object from S3 / MinIO.
 * Silently succeeds if the object does not exist.
 */
export async function storageDelete(relKey: string): Promise<void> {
  const client = getS3Client();
  const key = normalizeKey(relKey);

  await client.send(
    new DeleteObjectCommand({ Bucket: BUCKET, Key: key })
  );
}
