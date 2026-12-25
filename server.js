/*
 * The web server for Railway (or any computer with Node): it serves the built app from dist/ and runs
 * the functions in api/, which Vercel would otherwise run itself.
 *
 *   npm run build && npm start
 */
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import config from './api/config.js';
import counter from './api/counter.js';
import media from './api/media.js';
import trees from './api/trees/index.js';
import tree from './api/trees/[id].js';
import upload from './api/upload.js';
import { prepareStorage, storageKind } from './api/_lib/storage.js';

const PORT = Number(process.env.PORT) || 3000;
const DIST = fileURLToPath(new URL('./dist', import.meta.url));
const MAX_BODY = 1024 * 1024; // photos don't pass through here

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
};
const COMPRESSED = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt', '.md', '.glb', '.hdr', '.wasm']);

// ---- the functions in api/ ----
const ROUTES = [
  [/^\/api\/config$/, config],
  [/^\/api\/counter$/, counter],
  [/^\/api\/upload$/, upload],
  [/^\/api\/trees$/, trees],
  [/^\/api\/trees\/(?<id>[^/]+)$/, tree],
  [/^\/media\/(?<path>.+)$/, media],
];

const readBody = async (req) => {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw Object.assign(new Error('This request is too large.'), { status: 413 });
    parts.push(part);
  }
  const text = Buffer.concat(parts).toString('utf8');
  if (!text) return undefined;
  if (!/json/i.test(req.headers['content-type'] || '')) return text;
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('This request could not be read.'), { status: 400 });
  }
};

async function runFunction(handler, params, url, req, res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); return res; };
  try {
    req.query = { ...Object.fromEntries(url.searchParams), ...params };
    req.body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
    await handler(req, res);
  } catch (error) {
    if (!error.status) console.error(`${req.method} ${url.pathname} failed:`, error);
    if (!res.headersSent) res.status(error.status || 500).json({ error: error.status ? error.message : 'Something went wrong.' });
    else res.end();
  }
}

// ---- the app's own files ----
const packed = new Map(); // compressed copies, made on first use
const pack = { br: (data) => promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }), gzip: promisify(gzip) };

async function sendFile(pathname, req, res) {
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = normalize(join(DIST, pathname));
  const info = file.startsWith(DIST + sep) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) {
    if (!extname(pathname)) { res.writeHead(302, { Location: '/' }).end(); return; } // a mistyped address
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }

  const extension = extname(file).toLowerCase();
  const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  res.setHeader('Content-Type', TYPES[extension] || 'application/octet-stream');
  res.setHeader('ETag', etag);
  // built files have a new name each time they change; the page and service worker must always be fresh
  res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable'
    : ['.html', '.js', '.json', '.webmanifest'].includes(extension) ? 'no-cache' : 'public, max-age=3600');
  if (req.headers['if-none-match']?.replace(/^W\//, '') === etag) { res.writeHead(304).end(); return; }

  // songs are asked for in pieces
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end(); return; }
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
    return;
  }

  const accepts = String(req.headers['accept-encoding'] || '');
  const encoding = !COMPRESSED.has(extension) ? null : /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : null;
  if (encoding) {
    const key = `${encoding} ${file}`;
    if (!packed.has(key)) packed.set(key, readFile(file).then(pack[encoding]));
    const data = await packed.get(key);
    res.writeHead(200, { 'Content-Encoding': encoding, 'Content-Length': data.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : data);
    return;
  }
  res.writeHead(200, { 'Content-Length': info.size, 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok'); return; }
    for (const [pattern, handler] of ROUTES) {
      const match = pattern.exec(pathname);
      if (match) { await runFunction(handler, { ...match.groups }, url, req, res); return; }
    }
    if (pathname.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"Not found"}'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    await sendFile(pathname, req, res);
  } catch (error) {
    console.error('Request failed:', error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

server.listen(PORT, () => {
  console.log(`The tree is up on port ${PORT}. Sharing: ${storageKind === 'none' ? 'off (no storage connected)' : storageKind}.`);
  prepareStorage().catch((error) => console.error('Could not set up the bucket, so uploads may fail:', error.message));
});

// Railway asks the old version to stop once the new one is up
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 8000).unref();
  });
}
