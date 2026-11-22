import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config';

const common = {
  region: config.S3_REGION,
  forcePathStyle: true, // required for MinIO
  credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
};

// Internal client (server -> MinIO) and public client (signs URLs the browser can reach).
export const s3 = new S3Client({ ...common, endpoint: config.S3_ENDPOINT });
const s3Public = new S3Client({ ...common, endpoint: config.S3_PUBLIC_ENDPOINT ?? config.S3_ENDPOINT });

export function presignUpload(key: string, contentType: string) {
  return getSignedUrl(
    s3Public,
    new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );
}

export function presignDownload(key: string, filename: string) {
  return getSignedUrl(
    s3Public,
    new GetObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: key,
      ResponseContentDisposition: `inline; filename="${encodeURIComponent(filename)}"`,
    }),
    { expiresIn: 3600 },
  );
}
