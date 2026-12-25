/** Some computers give no type for files such as .mkv, so the name counts too. */
export const isVideoFile = (file: File) =>
  file.type.startsWith('video/') || (!file.type && /\.(mp4|m4v|mov|webm|mkv|avi|3gp)$/i.test(file.name));

export const CANT_PLAY =
  "This browser can't play that video. It may be in the iPhone HEVC format. Save it as MP4 (H.264) and add it again.";

/**
 * Tries the video before it goes on the tree. With HEVC, browsers often play the sound without a picture and
 * report no error, so a video with no width counts as unplayable.
 */
export const canPlayVideo = (file: File): Promise<boolean> =>
  new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      video.onloadedmetadata = video.onloadeddata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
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
