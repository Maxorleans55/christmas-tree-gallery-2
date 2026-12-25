import { storageKind } from './_lib/storage.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    storage: storageKind,
    share: storageKind !== 'none',
  });
}
