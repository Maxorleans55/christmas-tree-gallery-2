import * as blob from '@vercel/blob';

/*
 * Where shared trees and their photos, videos and songs are kept:
 *  - a Railway bucket (or any S3-compatible storage) when the S3 variables are set, or
 *  - Vercel Blob when BLOB_READ_WRITE_TOKEN is set.
 */
const env = process.env;
const S3 = {
  bucket: env.S3_BUCKET || env.BUCKET || env.AWS_S3_BUCKET_NAME,
  endpoint: env.S3_ENDPOINT || env.ENDPOINT || env.AWS_ENDPOINT_URL,
  region: env.S3_REGION || env.REGION || env.AWS_DEFAULT_REGION || 'auto',
  key: env.S3_ACCESS_KEY_ID || env.ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID,
  secret: env.S3_SECRET_ACCESS_KEY || env.SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY,
};
const hasBucket = Boolean(S3.bucket && S3.endpoint && S3.key && S3.secret);

export const storageKind = hasBucket ? 'bucket' : env.BLOB_READ_WRITE_TOKEN ? 'blob' : 'none';
/** Signs the edit links when TREE_SECRET is not set. */
export const storageSecret = hasBucket ? S3.secret : env.BLOB_READ_WRITE_TOKEN;

let connection;
const connect = () => (connection ??= import('@aws-sdk/client-s3').then((sdk) => ({
  sdk,
  client: new sdk.S3Client({
    endpoint: S3.endpoint,
    region: S3.region,
    credentials: { accessKeyId: S3.key, secretAccessKey: S3.secret },
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true', // only for older buckets
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  }),
})));

export async function writeText(path, text, { contentType, overwrite = false }) {
  if (hasBucket) {
    const { sdk, client } = await connect();
    await client.send(new sdk.PutObjectCommand({ Bucket: S3.bucket, Key: path, Body: text, ContentType: contentType }));
    return;
  }
  await blob.put(path, text, { access: 'public', addRandomSuffix: false, allowOverwrite: overwrite, contentType, cacheControlMaxAge: 60 });
}

/** The text of a file, or null when there is none. */
export async function readText(path) {
  if (hasBucket) {
    const { sdk, client } = await connect();
    try {
      const file = await client.send(new sdk.GetObjectCommand({ Bucket: S3.bucket, Key: path }));
      return await file.Body.transformToString();
    } catch (error) {
      if (error?.name === 'NoSuchKey' || error?.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }
  const result = await blob.get(path, { access: 'public', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return new Response(result.stream).text();
}

/** Every file whose path starts with `prefix`, as { path, size }. */
export async function listFiles(prefix) {
  const files = [];
  let cursor;
  do {
    if (hasBucket) {
      const { sdk, client } = await connect();
      const page = await client.send(new sdk.ListObjectsV2Command({ Bucket: S3.bucket, Prefix: prefix, ContinuationToken: cursor }));
      files.push(...(page.Contents ?? []).map((file) => ({ path: file.Key, size: file.Size ?? 0 })));
      cursor = page.IsTruncated ? page.NextContinuationToken : undefined;
    } else {
      const page = await blob.list({ prefix, cursor });
      files.push(...page.blobs.map((file) => ({ path: file.pathname, size: file.size })));
      cursor = page.hasMore ? page.cursor : undefined;
    }
  } while (cursor);
  return files;
}

/** A form the browser can send one file to, straight to the bucket. */
export async function createUploadForm(path, contentType, maxBytes) {
  const { client } = await connect();
  const { createPresignedPost } = await import('@aws-sdk/s3-presigned-post');
  return createPresignedPost(client, {
    Bucket: S3.bucket,
    Key: path,
    Expires: 60 * 60,
    Fields: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=2592000' },
    Conditions: [['content-length-range', 1, maxBytes]],
  });
}

/** A temporary address for a file in the bucket, which is private. */
export async function fileAddress(path, seconds) {
  const { sdk, client } = await connect();
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  return getSignedUrl(client, new sdk.GetObjectCommand({ Bucket: S3.bucket, Key: path }), { expiresIn: seconds });
}

/** Lets browsers send files to the bucket and show them on the tree. */
export async function prepareStorage() {
  if (!hasBucket) return;
  const { sdk, client } = await connect();
  await client.send(new sdk.PutBucketCorsCommand({
    Bucket: S3.bucket,
    CORSConfiguration: {
      CORSRules: [{ AllowedOrigins: ['*'], AllowedMethods: ['GET', 'HEAD', 'POST'], AllowedHeaders: ['*'], ExposeHeaders: ['Content-Length', 'Content-Range', 'ETag'], MaxAgeSeconds: 86400 }],
    },
  }));
}
