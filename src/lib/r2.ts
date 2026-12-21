import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function getEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getR2Client(): S3Client {
  return new S3Client({
    forcePathStyle: true,
    region: getEnv("STORAGE_REGION"),
    endpoint: getEnv("STORAGE_ENDPOINT"),
    credentials: {
      accessKeyId: getEnv("STORAGE_ACCESS_KEY_ID"),
      secretAccessKey: getEnv("STORAGE_SECRET_ACCESS_KEY"),
    },
  });
}

export function getR2Bucket(): string {
  return getEnv("STORAGE_BUCKET_NAME");
}

export async function createUploadUrl(params: {
  key: string;
  contentType: string;
  contentLength: number;
}): Promise<string> {
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: getR2Bucket(),
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });
  return getSignedUrl(client, command, { expiresIn: 300 });
}

export async function createDownloadUrl(params: {
  key: string;
  filename: string;
  mimeType?: string;
  inline?: boolean;
}): Promise<string> {
  const client = getR2Client();
  const safeName = params.filename.replace(/["\r\n]+/g, "_");
  const disposition = params.inline ? "inline" : "attachment";
  const command = new GetObjectCommand({
    Bucket: getR2Bucket(),
    Key: params.key,
    ResponseContentDisposition: `${disposition}; filename="${safeName}"`,
    ...(params.mimeType ? { ResponseContentType: params.mimeType } : {}),
  });
  return getSignedUrl(client, command, { expiresIn: 600 });
}


export async function deleteR2Object(key: string): Promise<void> {
  const client = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
    })
  );
}
