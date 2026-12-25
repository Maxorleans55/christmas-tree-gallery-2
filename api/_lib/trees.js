import crypto from 'node:crypto';
import { readText, storageKind, storageSecret, writeText } from './storage.js';

const SECRET = process.env.TREE_SECRET || storageSecret || 'local-development-secret'; // the last is never used: sharing needs storage

export const storageEnabled = storageKind !== 'none';

export function createTreeId() {
  return crypto.randomBytes(9).toString('base64url');
}

export function signTreeId(id) {
  return crypto.createHmac('sha256', SECRET).update(id).digest('base64url');
}

export function verifyTreeToken(id, token) {
  if (typeof token !== 'string' || !token) return false;
  const expected = signTreeId(id);
  const given = Buffer.from(token);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

const manifestPath = (id) => `trees/${id}.json`;

export async function writeManifest(id, manifest) {
  await writeText(manifestPath(id), JSON.stringify(manifest), { contentType: 'application/json', overwrite: true });
}

export async function readManifest(id) {
  const text = await readText(manifestPath(id));
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

const cleanText = (value, maxLength) => {
  if (typeof value !== 'string') return '';
  // Strip control characters and collapse whitespace
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
};

const cleanUrl = (value) => {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url || url.length > 2000) return '';
  if (url.startsWith('/')) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return '';
};

const cleanVector = (value) => {
  if (!Array.isArray(value) || value.length !== 3) return [0, 0, 0];
  return value.map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(-1000, Math.min(1000, n)) : 0));
};

const GIFT_ITEMS = new Set(['heart', 'teddy', 'ring', 'rose', 'letter']);
const GIFT_BOXES = 25;

const cleanGifts = (gifts) => {
  const boxes = new Map();
  for (const gift of Array.isArray(gifts) ? gifts.slice(0, GIFT_BOXES) : []) {
    if (!Number.isInteger(gift?.box) || gift.box < 0 || gift.box >= GIFT_BOXES) continue;
    const url = cleanUrl(gift.url);
    boxes.set(gift.box, {
      box: gift.box,
      item: GIFT_ITEMS.has(gift.item) ? gift.item : 'heart',
      message: cleanText(gift.message, 400) || undefined, // 200 characters, some emoji count double
      url: url || undefined,
      mediaType: url ? (gift.mediaType === 'video' ? 'video' : 'image') : undefined,
    });
  }
  return [...boxes.values()];
};

const PLACEHOLDERS = new Set(['snowflake', 'bell', 'tree']);

export function sanitizeManifest(id, input, existing) {
  const photos = Array.isArray(input?.photos) ? input.photos.slice(0, 100) : [];
  const tracks = Array.isArray(input?.tracks) ? input.tracks.slice(0, 30) : [];
  const now = Date.now();

  return {
    id,
    version: 1,
    title: cleanText(input?.title, 80),
    photos: photos.map((photo, index) => ({
      id: cleanText(photo?.id, 80) || `photo-${index}`,
      url: cleanUrl(photo?.url),
      mediaType: photo?.mediaType === 'video' ? 'video' : photo?.mediaType === 'image' ? 'image' : undefined,
      caption: cleanText(photo?.caption, 160) || undefined,
      placeholderType: PLACEHOLDERS.has(photo?.placeholderType) ? photo.placeholderType : undefined,
      position: cleanVector(photo?.position),
      rotation: cleanVector(photo?.rotation),
    })),
    tracks: tracks
      .map((track) => ({
        src: cleanUrl(track?.src),
        title: cleanText(track?.title, 120) || 'Untitled song',
        artist: cleanText(track?.artist, 120) || undefined,
      }))
      .filter((track) => track.src),
    gifts: cleanGifts(input?.gifts),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}
