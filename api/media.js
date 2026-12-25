import { fileAddress, storageKind } from './_lib/storage.js';

const PATH = /^trees\/[A-Za-z0-9_-]{6,40}\/[A-Za-z0-9._-]+$/;
const HOUR = 60 * 60;

/** Sends the browser on to a file in the private bucket. */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const { path } = req.query;
  if (storageKind !== 'bucket' || typeof path !== 'string' || !PATH.test(path) || path.includes('..')) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  try {
    const address = await fileAddress(path, 24 * HOUR);
    res.setHeader('Cache-Control', `private, max-age=${12 * HOUR}`); // the address lasts longer than this
    res.setHeader('Location', address);
    res.status(302).end();
  } catch (error) {
    console.error('Media address failed:', error);
    res.status(500).json({ error: 'Could not load the file.' });
  }
}
