import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

let client: S3Client | null = null;

function getClient(): S3Client | null {
  if (client) return client;
  const key = process.env.AWS_KEY;
  const secret = process.env.AWS_SECRET;
  if (!key || !secret) return null;
  client = new S3Client({
    region: "us-east-1",
    credentials: { accessKeyId: key, secretAccessKey: secret },
  });
  return client;
}

export async function uploadToS3(key: string, body: Buffer | string): Promise<boolean> {
  const c = getClient();
  if (!c) return false;
  const bucket = process.env.S3_BUCKET || "mamasters-results";
  await c.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }));
  return true;
}

export function s3Configured(): boolean {
  return Boolean(process.env.AWS_KEY && process.env.AWS_SECRET);
}
