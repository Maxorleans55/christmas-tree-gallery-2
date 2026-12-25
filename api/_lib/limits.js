import crypto from 'node:crypto';
import { listFiles, storageSecret, writeText } from './storage.js';

// Limits that stop strangers from filling the storage. Each can be changed with an env variable.
const limitFromEnv = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const MAX_TREES_PER_IP = limitFromEnv('MAX_TREES_PER_IP_PER_DAY', 30);
const MAX_TREES_TOTAL = limitFromEnv('MAX_TREES_PER_DAY', 300);
const MAX_FILES_PER_TREE = limitFromEnv('MAX_FILES_PER_TREE', 200);
const MAX_TREE_BYTES = limitFromEnv('MAX_TREE_MB', 1024) * 1024 * 1024;

// The address is hashed with the server secret, so no raw IP is ever stored.
const hashIp = (req) => {
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const secret = process.env.TREE_SECRET || storageSecret || '';
  return crypto.createHmac('sha256', secret).update(ip).digest('hex').slice(0, 24);
};

/** Records one new tree for today, or returns false when today's limit is reached. */
export async function allowTreeCreation(req) {
  const dayPrefix = `limits/${new Date().toISOString().slice(0, 10)}/`;
  const ipPrefix = `${dayPrefix}${hashIp(req)}-`;

  const today = await listFiles(dayPrefix);
  if (today.length >= MAX_TREES_TOTAL) return false;
  if (today.filter((file) => file.path.startsWith(ipPrefix)).length >= MAX_TREES_PER_IP) return false;

  await writeText(`${ipPrefix}${crypto.randomBytes(6).toString('hex')}`, '1', { contentType: 'text/plain' });
  return true;
}

/** How many more bytes a tree may upload. Throws when it has no room left. */
export async function getRemainingTreeBytes(treeId) {
  const files = await listFiles(`trees/${treeId}/`);
  if (files.length >= MAX_FILES_PER_TREE) {
    throw new Error('This tree has reached its file limit.');
  }
  const remaining = MAX_TREE_BYTES - files.reduce((total, file) => total + file.size, 0);
  if (remaining <= 0) {
    throw new Error('This tree has reached its storage limit.');
  }
  return remaining;
}
