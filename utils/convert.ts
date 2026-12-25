/**
 * Turns photos and videos that browsers can't show into ones they can, on the visitor's own device.
 * Nothing is sent to a server. The tools are downloaded only when somebody adds such a file:
 * - ffmpeg.wasm (https://github.com/ffmpegwasm/ffmpeg.wasm): the wrapper is MIT, the converter itself GPL-2.0-or-later
 * - heic-to (https://github.com/hoppergee/heic-to): LGPL-3.0
 */
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import { canPlayVideo, isVideoFile } from './video';

const CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
const IMAGE = /\.(jpe?g|png|gif|webp|avif|bmp|svg|ico|heic|heif|tiff?|tga|psd|jp2|jxl|exr|hdr|pcx|ppm|dng|cr2|nef|arw)$/i;

export type Progress = (text: string) => void;

const withName = (blob: Blob, name: string, extension: string, type: string) =>
  new File([blob], `${name.replace(/\.[^.]+$/, '')}.${extension}`, { type });

let converter: Promise<FFmpeg> | null = null;
const getConverter = () => {
  converter ??= (async () => {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const local = async (name: string, type: string) => {
      const response = await fetch(`${CORE}/${name}`);
      if (!response.ok) throw new Error('The converter could not be downloaded.');
      return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
    };
    const [coreURL, wasmURL] = await Promise.all([local('ffmpeg-core.js', 'text/javascript'), local('ffmpeg-core.wasm', 'application/wasm')]);
    const ffmpeg = new FFmpeg();
    await ffmpeg.load({ coreURL, wasmURL });
    return ffmpeg;
  })();
  converter.catch(() => { converter = null; }); // offline just now: a later file may try again
  return converter;
};

const runFfmpeg = async (file: File, output: string, options: string[], onPercent?: (percent: number) => void) => {
  const ffmpeg = await getConverter();
  const input = `in${file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? ''}`;
  const report = ({ progress }: { progress: number }) => onPercent?.(Math.min(99, Math.max(0, Math.round(progress * 100))));
  ffmpeg.on('progress', report);
  try {
    await ffmpeg.writeFile(input, new Uint8Array(await file.arrayBuffer()));
    if (await ffmpeg.exec(['-i', input, ...options, output])) throw new Error('This file could not be converted.');
    const data = await ffmpeg.readFile(output) as Uint8Array;
    if (!data.length) throw new Error('This file could not be converted.');
    return new Blob([data as unknown as BlobPart]);
  } catch (error) {
    ffmpeg.terminate(); // start afresh next time: a crash can leave it out of memory
    converter = null;
    throw error;
  } finally {
    ffmpeg.off('progress', report);
    if (converter) await Promise.allSettled([ffmpeg.deleteFile(input), ffmpeg.deleteFile(output)]);
  }
};

const canShowImage = (file: File) =>
  new Promise<boolean>((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const finish = (ok: boolean) => { URL.revokeObjectURL(url); resolve(ok); };
    image.onload = () => finish(image.naturalWidth > 0 || /svg/.test(file.type));
    image.onerror = () => finish(false);
    image.src = url;
  });

const videoOptions = [
  // 960 px is sharp enough for the player, and keeps the wait bearable on phones and laptops
  '-vf', 'scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '25',
  '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart',
];

/** Runs jobs one after another. */
const makeLine = () => {
  let last: Promise<unknown> = Promise.resolve();
  return <T,>(job: () => Promise<T>): Promise<T> => {
    const turn = last.then(job);
    last = turn.catch(() => {});
    return turn;
  };
};
const checking = makeLine();   // quick; one at a time so the checks don't fight over the video decoder
const converting = makeLine(); // slow and heavy on memory; never holds up files that need no converting

/** A smaller MP4 copy of a video. */
export const shrinkVideo = (file: File, onProgress: Progress = () => {}): Promise<File> =>
  converting(async () => {
    onProgress(`Getting ${file.name} ready…`);
    const blob = await runFfmpeg(file, 'out.mp4', videoOptions, (percent) => onProgress(`Converting ${file.name}… ${percent}%`));
    return withName(blob, file.name, 'mp4', 'video/mp4');
  });

const convertPhoto = (file: File, onProgress: Progress): Promise<File> =>
  converting(async () => {
    onProgress(`Converting ${file.name}…`);
    const { heicTo, isHeic } = await import('heic-to');
    const blob = await isHeic(file).catch(() => false)
      ? await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 })
      : await runFfmpeg(file, 'out.jpg', ['-frames:v', '1', '-q:v', '3']);
    return withName(blob, file.name, 'jpg', 'image/jpeg');
  });

/** Gives back the same file if the browser can show it, otherwise a JPG or MP4 copy. Throws if neither works. */
export const makeShowable = async (file: File, onProgress: Progress = () => {}): Promise<File> => {
  const video = isVideoFile(file);
  if (await checking(() => (video ? canPlayVideo(file) : canShowImage(file)))) return file;
  if (video) return shrinkVideo(file, onProgress);
  if (!file.type.startsWith('image/') && !IMAGE.test(file.name)) throw new Error('This is not a photo or a video.');
  return convertPhoto(file, onProgress);
};

/** Offered by the file picker. Windows gives formats like HEIC and MKV no type, so they are named too. */
export const MEDIA_ACCEPT = 'image/*,video/*,.heic,.heif,.tif,.tiff,.psd,.tga,.jp2,.mkv,.avi,.wmv,.flv,.mov,.m4v,.3gp,.mts,.m2ts,.mpg,.mpeg,.ogv,.vob,.webm';
