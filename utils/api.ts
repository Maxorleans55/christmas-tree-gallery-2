import { TreeManifest } from '../types';

export interface ApiConfig {
  storage: 'bucket' | 'blob' | 'none';
  share: boolean;
}

const parseJson = async (response: Response) => {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The sharing service is not available on this server.');
  }
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  return data;
};

export const isRemoteUrl = (url: string) => /^https?:\/\//i.test(url);

export const fetchApiConfig = async (): Promise<ApiConfig> => {
  try {
    const response = await fetch('/api/config', { cache: 'no-store' });
    const data = await parseJson(response);
    return {
      storage: data.storage === 'bucket' || data.storage === 'blob' ? data.storage : 'none',
      share: Boolean(data.share),
    };
  } catch {
    return { storage: 'none', share: false };
  }
};

// Files in a Railway bucket are saved as /media/..., so that trees still work if the app's address changes
const MEDIA = '/media/';
type Files = Pick<TreeManifest, 'photos' | 'tracks' | 'gifts'>;
const mapFiles = <T extends Files>(tree: T, change: (url: string) => string): T => ({
  ...tree,
  photos: tree.photos.map((photo) => (photo.url ? { ...photo, url: change(photo.url) } : photo)),
  tracks: tree.tracks.map((track) => ({ ...track, src: change(track.src) })),
  gifts: tree.gifts?.map((gift) => (gift.url ? { ...gift, url: change(gift.url) } : gift)),
});
const toFull = (url: string) => (url.startsWith(MEDIA) ? `${window.location.origin}${url}` : url);
const toSaved = (url: string) => (url.startsWith(`${window.location.origin}${MEDIA}`) ? url.slice(window.location.origin.length) : url);

export const createTree = async (title: string): Promise<{ id: string; editToken: string }> => {
  const response = await fetch('/api/trees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await parseJson(response);
  if (!data?.id || !data?.editToken) throw new Error('The server did not return a tree.');
  return { id: data.id, editToken: data.editToken };
};

export const fetchTree = async (id: string): Promise<TreeManifest> => {
  const response = await fetch(`/api/trees/${encodeURIComponent(id)}`, { cache: 'no-store' });
  const data = await parseJson(response);
  if (!data?.manifest) throw new Error('Tree not found.');
  return mapFiles(data.manifest as TreeManifest, toFull);
};

export const saveTree = async (
  id: string,
  editToken: string,
  manifest: Pick<TreeManifest, 'title' | 'photos' | 'tracks' | 'gifts'>
): Promise<TreeManifest> => {
  const response = await fetch(`/api/trees/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${editToken}`,
    },
    body: JSON.stringify({ manifest: mapFiles(manifest, toSaved) }),
  });
  const data = await parseJson(response);
  if (!data?.manifest) throw new Error('The tree could not be saved.');
  return mapFiles(data.manifest as TreeManifest, toFull);
};

const safeFileName = (name: string) =>
  (name || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-80) || 'file';

// Phones and computers sometimes leave out a file's type
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
};

const uploadToBucket = async (file: File, pathname: string, treeId: string, editToken: string, onProgress?: (percentage: number) => void): Promise<string> => {
  const contentType = file.type || TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''] || '';
  const form = await parseJson(await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ treeId, editToken, pathname, contentType, size: file.size }),
  }));
  const body = new FormData();
  Object.entries(form.fields as Record<string, string>).forEach(([name, value]) => body.append(name, value));
  body.append('file', file); // the bucket ignores anything after the file

  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest(); // fetch can't report progress
    request.open('POST', form.url);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.((event.loaded / event.total) * 100); };
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error('A file could not be uploaded. Please try again.')));
    request.onerror = () => reject(new Error('The connection was lost during an upload. Please try again.'));
    request.send(body);
  });
  return toFull(form.path);
};

export const uploadFile = async (
  file: File,
  treeId: string,
  editToken: string,
  onProgress?: (percentage: number) => void
): Promise<string> => {
  const pathname = `trees/${treeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(file.name)}`;
  if ((await fetchApiConfig()).storage === 'bucket') return uploadToBucket(file, pathname, treeId, editToken, onProgress);

  const { upload } = await import('@vercel/blob/client');

  const result = await upload(pathname, file, {
    access: 'public',
    handleUploadUrl: '/api/upload',
    clientPayload: JSON.stringify({ treeId, editToken }),
    contentType: file.type || undefined,
    multipart: file.size > 8 * 1024 * 1024,
    onUploadProgress: (event) => onProgress?.(event.percentage),
  });

  return result.url;
};

export const fileFromUrl = async (url: string, name: string, fallbackType: string): Promise<File> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not read ${name}.`);
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type || fallbackType });
};
