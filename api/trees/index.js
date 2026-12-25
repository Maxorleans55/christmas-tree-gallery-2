import {
  createTreeId,
  signTreeId,
  writeManifest,
  sanitizeManifest,
  storageEnabled,
} from '../_lib/trees.js';
import { allowTreeCreation } from '../_lib/limits.js';

export default async function handler(req, res) {
  if (!storageEnabled) {
    res.status(503).json({
      error: 'Sharing is not configured. Connect a bucket (Railway) or a Blob store (Vercel) to this deployment.',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    if (!(await allowTreeCreation(req))) {
      res.status(429).json({ error: 'Too many trees were shared today. Please try again tomorrow.' });
      return;
    }

    const id = createTreeId();
    const manifest = sanitizeManifest(id, { title: body.title, photos: [], tracks: [] });
    await writeManifest(id, manifest);

    res.status(201).json({
      id,
      editToken: signTreeId(id),
      manifest,
    });
  } catch (error) {
    console.error('Create tree failed:', error);
    res.status(500).json({ error: 'Could not create the tree. Please try again.' });
  }
}
