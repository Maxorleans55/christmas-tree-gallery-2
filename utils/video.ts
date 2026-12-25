/** Some computers give no type for files such as .mkv, so the name counts too. */
export const isVideoFile = (file: File) =>
  file.type.startsWith('video/') || (!file.type.startsWith('image/') && /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|f4v|3gp|3g2|mts|m2ts|mpe?g|ogv|vob|asf|divx|mxf)$/i.test(file.name));

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One try. A video with no width has sound but no picture, which is how browsers show a format they can't decode. */
const tryVideo = (file: File): Promise<boolean> =>
  new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      video.onloadedmetadata = video.onloadeddata = video.onerror = null;
      video.removeAttribute('src');
      video.load(); // lets go of the video decoder at once
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(true), 8000); // slow phone: give it the benefit of the doubt
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => { if (video.videoWidth > 0) finish(true); };
    video.onloadeddata = () => finish(video.videoWidth > 0);
    video.onerror = () => finish(false);
    video.src = url;
    video.load(); // iPhones need this
  });

/** Whether an MP4 or MOV file holds HEVC. The format is named near the start or the end. */
const isHevc = async (file: File): Promise<boolean> => {
  const part = 2 * 1024 * 1024;
  for (const blob of [file.slice(0, part), file.slice(Math.max(0, file.size - part))]) {
    const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    if (/\0\0[\s\S]{2}(hvc1|hev1)\0{6}/.test(text)) return true;
  }
  return false;
};

/**
 * Whether this browser can play the video. One failed try proves nothing: a laptop decodes only a few videos at a
 * time, so a good one can fail while the tree is busy. Only a format the browser doesn't know is turned down at once.
 */
export const canPlayVideo = async (file: File): Promise<boolean> => {
  if (await tryVideo(file)) return true;
  const knowsHevc = document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') !== '';
  if (!knowsHevc && await isHevc(file).catch(() => false)) return false;
  for (const pause of [700, 1500]) {
    await wait(pause);
    if (await tryVideo(file)) return true;
  }
  return false;
};
