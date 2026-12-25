import crypto from 'node:crypto';
import { handleUpload } from '@vercel/blob/client';
import { readManifest, verifyTreeToken, storageEnabled } from './_lib/trees.js';
import { createUploadForm, storageKind } from './_lib/storage.js';
import { getRemainingTreeBytes } from './_lib/limits.js';

// Browsers label the same audio/video format differently (Chrome reports M4A as audio/x-m4a),
// so whole families are allowed instead of a list of exact names.
const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/*',
  'audio/*',
];

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const isAllowed = (type) => ALLOWED_TYPES.some((allowed) => (allowed.endsWith('/*') ? type.startsWith(allowed.slice(0, -1)) : type === allowed));

/** For a bucket: checks the request, then returns a form that takes just this one file. */
async function prepareBucketUpload({ treeId, editToken, pathname, contentType, size }) {
  if (!treeId || !verifyTreeToken(treeId, editToken)) throw new Error('You do not have permission to add files to this tree.');
  const prefix = `trees/${treeId}/`;
  const filename = typeof pathname === 'string' && pathname.startsWith(prefix) ? pathname.slice(prefix.length) : '';
  if (!/^[A-Za-z0-9._-]{1,150}$/.test(filename) || filename.includes('..')) throw new Error('Invalid upload path.');
  const type = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!/^[a-z]+\/[a-z0-9.+-]+$/.test(type) || !isAllowed(type)) throw new Error('This type of file cannot be added.');
  if (!(await readManifest(treeId))) throw new Error('Tree not found.');

  const maxBytes = Math.min(MAX_UPLOAD_BYTES, await getRemainingTreeBytes(treeId));
  if (!(size > 0) || size > maxBytes) throw new Error('This file is too large.');
  const path = `${prefix}${crypto.randomBytes(6).toString('hex')}-${filename}`; // so that nobody can replace a file
  const { url, fields } = await createUploadForm(path, type, maxBytes);
  return { url, fields, path: `/media/${path}` };
}

export default async function handler(req, res) {
  if (!storageEnabled) {
    res.status(503).json({ error: 'File storage is not configured on this deployment.' });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;

    if (storageKind === 'bucket') {
      res.status(200).json(await prepareBucketUpload(body ?? {}));
      return;
    }

    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let payload = {};
        try {
          payload = JSON.parse(clientPayload || '{}');
        } catch {
          throw new Error('Invalid upload request.');
        }

        const { treeId, editToken } = payload;
        if (!treeId || !verifyTreeToken(treeId, editToken)) {
          throw new Error('You do not have permission to add files to this tree.');
        }

        const prefix = `trees/${treeId}/`;
        if (!pathname.startsWith(prefix)) {
          throw new Error('Invalid upload path.');
        }
        const filename = pathname.slice(prefix.length);
        if (!/^[A-Za-z0-9._-]+$/.test(filename) || filename.includes('..')) {
          throw new Error('Invalid upload path.');
        }

        const manifest = await readManifest(treeId);
        if (!manifest) {
          throw new Error('Tree not found.');
        }

        // Throws once the tree has used up its files or storage
        const remainingBytes = await getRemainingTreeBytes(treeId);

        return {
          allowedContentTypes: ALLOWED_TYPES,
          maximumSizeInBytes: Math.min(MAX_UPLOAD_BYTES, remainingBytes),
          addRandomSuffix: true,
          allowOverwrite: false,
          cacheControlMaxAge: 60 * 60 * 24 * 30,
        };
      },
      onUploadCompleted: async () => {
        // The tree manifest is saved by the client after all uploads finish.
      },
    });

    res.status(200).json(result);
  } catch (error) {
    console.error('Upload token failed:', error);
    res.status(400).json({ error: error?.message || 'Upload failed.' });
  }
}
