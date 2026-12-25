import {
  readManifest,
  writeManifest,
  verifyTreeToken,
  sanitizeManifest,
  storageEnabled,
} from '../_lib/trees.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{6,40}$/;

export default async function handler(req, res) {
  if (!storageEnabled) {
    res.status(503).json({ error: 'Sharing is not configured on this deployment.' });
    return;
  }

  const { id } = req.query;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    res.status(404).json({ error: 'Tree not found' });
    return;
  }

  if (req.method === 'GET') {
    try {
      const manifest = await readManifest(id);
      if (!manifest) {
        res.status(404).json({ error: 'Tree not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ manifest });
    } catch (error) {
      console.error('Read tree failed:', error);
      res.status(500).json({ error: 'Could not load the tree.' });
    }
    return;
  }

  if (req.method === 'PUT') {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!verifyTreeToken(id, token)) {
      res.status(401).json({ error: 'You do not have permission to edit this tree.' });
      return;
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const payload = body.manifest || body;
      if (JSON.stringify(payload).length > 600_000) {
        res.status(413).json({ error: 'This tree is too large to save.' });
        return;
      }

      const existing = await readManifest(id);
      if (!existing) {
        res.status(404).json({ error: 'Tree not found' });
        return;
      }

      const manifest = sanitizeManifest(id, payload, existing);
      await writeManifest(id, manifest);
      res.status(200).json({ manifest });
    } catch (error) {
      console.error('Update tree failed:', error);
      res.status(500).json({ error: 'Could not save the tree. Please try again.' });
    }
    return;
  }

  res.setHeader('Allow', 'GET, PUT');
  res.status(405).json({ error: 'Method not allowed' });
}
